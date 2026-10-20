import { Types } from "mongoose";
import Orden from "../Models/Orden";
import DetalleOrdenCompra from "../Models/DetalleOrdenCompra";
import { Cliente, Finca, TipoLabor } from "../Models/catalogos";
import { validarOrden } from "../controllers/ordenController";
import { recalcularOrden } from "./trabajoService";
import { syncOrdenMovement } from "./financialMovementService";
import { calcularImportes } from "./trabajoService";
import { round2 } from "../utils/validation";
import type { Celda, Hojas } from "../utils/xlsx";
import { analizarCobranza, ejecutarCobranza, type PlanCobranza } from "./importacionCobranzaService";

// Importación de la planilla "Control profesional OC" (hojas CONTROL OC y DETALLE).
// Facturas, cobros y retenciones se importan en otra etapa.
// Regla: no se crea nada que no esté en la planilla y no se pisa nada existente.

const claveDe = (texto: unknown) =>
  String(texto ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** "Ucuchacra (Limon)" → "ucuchacra": en la planilla la finca suele llevar una aclaración entre paréntesis. */
const claveFinca = (texto: unknown) => claveDe(String(texto ?? "").replace(/\(.*?\)/g, ""));

const TOLERANCIA = 1; // pesos de diferencia aceptados por redondeo

export interface TrabajoPlan {
  fila: number;
  finca: string;
  labor: string;
  plantas: number;
  precioUnitario: number;
  neto: number;
  iva: number;
  total: number;
  observaciones: string;
  fincaId?: string;
  laborId?: string;
  clienteId?: string;
  alicuotaIva?: number;
}

export interface OrdenPlan {
  numero: string;
  fecha: string; // YYYY-MM-DD
  cliente: string;
  finca: string;
  descripcion: string;
  total: number;
  totalPlanilla: number | null;
  accion: "crear" | "existe" | "error";
  errores: string[];
  avisos: string[];
  trabajos: TrabajoPlan[];
}

export interface PlanImportacion {
  ordenes: OrdenPlan[];
  cobranza: PlanCobranza | null;
  resumen: { crear: number; existentes: number; conError: number; trabajos: number; total: number };
  hojasNoImportadas: string[];
  avisosGenerales: string[];
}

const encontrarEncabezado = (filas: Celda[][], primera: string) => {
  const i = filas.findIndex((f) => f.some((c) => claveDe(c) === claveDe(primera)));
  if (i < 0) return null;
  const cols = new Map<string, number>();
  filas[i].forEach((c, j) => c !== null && cols.set(claveDe(c), j));
  return { fila: i, cols };
};

const col = (enc: { cols: Map<string, number> }, ...nombres: string[]) => {
  for (const n of nombres) {
    const j = enc.cols.get(claveDe(n));
    if (j !== undefined) return j;
  }
  // Coincidencia por comienzo (ej. "IVA 10,5%" → "iva").
  for (const [k, j] of enc.cols) if (nombres.some((n) => k.startsWith(claveDe(n)))) return j;
  return -1;
};

/** Fecha de la planilla: "dd/mm/aaaa" o número de serie de Excel. Devuelve YYYY-MM-DD o null. */
const fechaPlanilla = (valor: Celda): string | null => {
  if (typeof valor === "number" && valor > 20000 && valor < 80000) {
    return new Date(Date.UTC(1899, 11, 30) + Math.round(valor) * 86400000).toISOString().slice(0, 10);
  }
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(valor ?? "").trim());
  if (!m) return null;
  const [d, mes, a] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const fecha = new Date(Date.UTC(a, mes - 1, d));
  if (fecha.getUTCDate() !== d || fecha.getUTCMonth() !== mes - 1) return null;
  return fecha.toISOString().slice(0, 10);
};

const numero = (valor: Celda) => (typeof valor === "number" ? valor : valor === null ? null : Number(String(valor).replace(/\./g, "").replace(",", ".")));
const texto = (valor: Celda) => (valor === null ? "" : String(valor).trim());
const dinero = (n: number) => `$ ${n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const analizarPlanilla = async (hojas: Hojas, userId: string): Promise<PlanImportacion> => {
  const nombreHoja = (buscado: string) => Object.keys(hojas).find((n) => claveDe(n) === claveDe(buscado));
  const hojaDetalle = nombreHoja("DETALLE");
  const hojaControl = nombreHoja("CONTROL OC");
  if (!hojaDetalle) throw new Error("No encontré la hoja «DETALLE» en el archivo. ¿Es la planilla de control de OC?");

  const [clientes, fincas, labores, existentes] = await Promise.all([
    Cliente.find({ userId }).lean<Array<{ _id: Types.ObjectId; nombre: string }>>(),
    Finca.find({ userId }).lean<Array<{ _id: Types.ObjectId; nombre: string; clienteId?: Types.ObjectId }>>(),
    TipoLabor.find({ userId }).lean<Array<{ _id: Types.ObjectId; nombre: string; alicuotaIva: number }>>(),
    Orden.find({ userId }).select("numero").lean<Array<{ numero: string }>>(),
  ]);
  const fincaPorClave = new Map(fincas.map((f) => [claveFinca(f.nombre), f]));
  const laborPorClave = new Map(labores.map((l) => [claveDe(l.nombre), l]));
  const clientePorId = new Map(clientes.map((c) => [String(c._id), c]));
  const numerosExistentes = new Set(existentes.map((o) => claveDe(o.numero)));

  // --- DETALLE: una fila por labor de cada OC ---
  const filasDet = hojas[hojaDetalle];
  const encDet = encontrarEncabezado(filasDet, "N.º OC");
  if (!encDet) throw new Error("La hoja DETALLE no tiene la columna «N.º OC».");
  const c = {
    fecha: col(encDet, "Fecha OC", "Fecha"),
    oc: col(encDet, "N.º OC"),
    finca: col(encDet, "Finca"),
    labor: col(encDet, "Tipo de labor", "Labor"),
    plantas: col(encDet, "Cantidad de plantas", "Plantas"),
    precio: col(encDet, "Precio unitario"),
    neto: col(encDet, "Neto"),
    iva: col(encDet, "IVA"),
    total: col(encDet, "Total facturado", "Total"),
    obs: col(encDet, "Observaciones"),
  };
  const faltantes = Object.entries(c).filter(([k, j]) => j < 0 && k !== "obs").map(([k]) => k);
  if (faltantes.length) throw new Error(`A la hoja DETALLE le faltan columnas: ${faltantes.join(", ")}.`);

  const ordenes = new Map<string, OrdenPlan>();
  const fechasOc = new Map<string, Set<string>>();
  for (let i = encDet.fila + 1; i < filasDet.length; i++) {
    const f = filasDet[i] ?? [];
    const oc = texto(f[c.oc]);
    if (!oc) continue;
    const fila = i + 1;
    const clave = claveDe(oc);
    let plan = ordenes.get(clave);
    if (!plan) {
      plan = { numero: oc, fecha: "", cliente: "", finca: "", descripcion: "", total: 0, totalPlanilla: null, accion: "crear", errores: [], avisos: [], trabajos: [] };
      ordenes.set(clave, plan);
      fechasOc.set(clave, new Set());
    }
    const fecha = fechaPlanilla(f[c.fecha]);
    if (fecha) fechasOc.get(clave)!.add(fecha);
    else plan.errores.push(`Fila ${fila}: la fecha «${texto(f[c.fecha])}» no es válida (se espera dd/mm/aaaa).`);

    const t: TrabajoPlan = {
      fila,
      finca: texto(f[c.finca]),
      labor: texto(f[c.labor]),
      plantas: numero(f[c.plantas]) ?? NaN,
      precioUnitario: numero(f[c.precio]) ?? NaN,
      neto: numero(f[c.neto]) ?? NaN,
      iva: numero(f[c.iva]) ?? NaN,
      total: numero(f[c.total]) ?? NaN,
      observaciones: c.obs >= 0 ? texto(f[c.obs]) : "",
    };
    const finca = fincaPorClave.get(claveFinca(t.finca));
    const labor = laborPorClave.get(claveDe(t.labor));
    if (!finca) plan.errores.push(`Fila ${fila}: la finca «${t.finca}» no está cargada en Configuración.`);
    if (!labor) plan.errores.push(`Fila ${fila}: la labor «${t.labor}» no está cargada en Configuración.`);
    if (!Number.isInteger(t.plantas) || t.plantas <= 0) plan.errores.push(`Fila ${fila}: la cantidad de plantas no es válida.`);
    if (!(t.precioUnitario > 0)) plan.errores.push(`Fila ${fila}: el precio unitario no es válido.`);
    if (finca && labor && Number.isInteger(t.plantas) && t.precioUnitario > 0) {
      t.fincaId = String(finca._id);
      t.laborId = String(labor._id);
      t.clienteId = finca.clienteId ? String(finca.clienteId) : undefined;
      t.alicuotaIva = labor.alicuotaIva;
      const calc = calcularImportes(t.plantas, t.precioUnitario, labor.alicuotaIva);
      if (Number.isFinite(t.neto) && Math.abs(calc.neto - t.neto) > TOLERANCIA)
        plan.avisos.push(`Fila ${fila}: el neto de la planilla (${dinero(t.neto)}) no coincide con plantas × precio (${dinero(calc.neto)}). Se usa plantas × precio.`);
      if (Number.isFinite(t.iva) && Math.abs(calc.iva - t.iva) > TOLERANCIA)
        plan.avisos.push(`Fila ${fila}: el IVA de la planilla (${dinero(t.iva)}) no coincide con el ${labor.alicuotaIva}% de la labor (${dinero(calc.iva)}).`);
      t.neto = calc.neto; t.iva = calc.iva; t.total = calc.total;
      t.finca = finca.nombre; t.labor = labor.nombre;
    }
    plan.trabajos.push(t);
  }

  // --- CONTROL OC: datos de cabecera para comparar ---
  const control = new Map<string, { fecha: string | null; total: number | null; laterales: number | null; techo: number | null; fila: number }>();
  if (hojaControl) {
    const filasCtl = hojas[hojaControl];
    const enc = encontrarEncabezado(filasCtl, "N.º OC");
    if (enc) {
      const cc = { fecha: col(enc, "Fecha OC"), oc: col(enc, "N.º OC"), total: col(enc, "Total facturado", "Total"), lat: col(enc, "Plantas laterales"), techo: col(enc, "Plantas techo") };
      for (let i = enc.fila + 1; i < filasCtl.length; i++) {
        const f = filasCtl[i] ?? [];
        const oc = texto(f[cc.oc]);
        if (!oc) continue;
        control.set(claveDe(oc), {
          fecha: fechaPlanilla(f[cc.fecha]),
          total: cc.total >= 0 ? numero(f[cc.total]) : null,
          laterales: cc.lat >= 0 ? numero(f[cc.lat]) : null,
          techo: cc.techo >= 0 ? numero(f[cc.techo]) : null,
          fila: i + 1,
        });
      }
    }
  }

  const avisosGenerales: string[] = [];
  for (const [clave, ctl] of control) {
    if (!ordenes.has(clave)) avisosGenerales.push(`La OC de la fila ${ctl.fila} de CONTROL OC no tiene filas en DETALLE: no se importa (no hay labores para cargarle).`);
  }

  // --- Armado final de cada orden ---
  for (const [clave, plan] of ordenes) {
    const fechas = [...fechasOc.get(clave)!];
    if (fechas.length > 1) plan.errores.push(`Las filas de esta OC tienen fechas distintas (${fechas.join(", ")}).`);
    plan.fecha = fechas[0] ?? "";

    const clientesOc = new Set(plan.trabajos.map((t) => t.clienteId).filter(Boolean));
    if (plan.trabajos.some((t) => t.fincaId && !t.clienteId)) plan.errores.push("Alguna finca no tiene cliente asignado en Configuración.");
    if (clientesOc.size > 1) plan.errores.push("Las fincas de esta OC son de clientes distintos.");
    plan.cliente = clientesOc.size === 1 ? clientePorId.get([...clientesOc][0]!)?.nombre ?? "" : "";
    plan.finca = [...new Set(plan.trabajos.map((t) => t.finca))].join(" / ");
    plan.descripcion = [...new Set(plan.trabajos.map((t) => t.observaciones).filter(Boolean))].join(" · ");
    plan.total = round2(plan.trabajos.reduce((s, t) => s + (Number.isFinite(t.total) ? t.total : 0), 0));

    const ctl = control.get(clave);
    if (ctl) {
      plan.totalPlanilla = ctl.total;
      if (ctl.total !== null && Math.abs(ctl.total - plan.total) > TOLERANCIA)
        plan.avisos.push(`El total en CONTROL OC (${dinero(ctl.total)}) no coincide con la suma del detalle (${dinero(plan.total)}). Se usa la suma del detalle.`);
      if (ctl.fecha && plan.fecha && ctl.fecha !== plan.fecha) plan.avisos.push(`La fecha en CONTROL OC (${ctl.fecha}) es distinta a la del detalle (${plan.fecha}).`);
      const lat = plan.trabajos.filter((t) => claveDe(t.labor).startsWith("laterales")).reduce((s, t) => s + t.plantas, 0);
      const techo = plan.trabajos.filter((t) => claveDe(t.labor).startsWith("techo")).reduce((s, t) => s + t.plantas, 0);
      if (ctl.laterales !== null && ctl.laterales !== lat) plan.avisos.push(`Plantas laterales: CONTROL OC dice ${ctl.laterales}, el detalle suma ${lat}.`);
      if (ctl.techo !== null && ctl.techo !== techo) plan.avisos.push(`Plantas de techo: CONTROL OC dice ${ctl.techo}, el detalle suma ${techo}.`);
    } else if (hojaControl) {
      plan.avisos.push("Esta OC no figura en la hoja CONTROL OC.");
    }

    if (numerosExistentes.has(clave)) plan.accion = "existe";
    else if (plan.errores.length) plan.accion = "error";
  }

  const lista = [...ordenes.values()].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.numero.localeCompare(b.numero));
  const aCrear = lista.filter((o) => o.accion === "crear");
  const cobranza = await analizarCobranza(hojas, userId, new Set(aCrear.map((o) => claveDe(o.numero))));
  return {
    ordenes: lista,
    cobranza,
    resumen: {
      crear: aCrear.length,
      existentes: lista.filter((o) => o.accion === "existe").length,
      conError: lista.filter((o) => o.accion === "error").length,
      trabajos: aCrear.reduce((s, o) => s + o.trabajos.length, 0),
      total: round2(aCrear.reduce((s, o) => s + o.total, 0)),
    },
    hojasNoImportadas: Object.keys(hojas).filter((n) => !["detalle", "control oc", ...(cobranza ? ["facturas", "cobros", "retenciones"] : [])].includes(claveDe(n))),
    avisosGenerales,
  };
};

/** Crea las órdenes marcadas "crear" con sus trabajos. Las órdenes quedan Pendientes (sin factura). */
export const ejecutarPlan = async (plan: PlanImportacion, userId: string) => {
  const creadas: string[] = [];
  const fallidas: Array<{ numero: string; motivo: string }> = [];
  for (const o of plan.ordenes.filter((x) => x.accion === "crear")) {
    let ordenId: Types.ObjectId | null = null;
    try {
      const datos = validarOrden({ numero: o.numero, cliente: o.cliente, finca: o.finca, fecha: o.fecha, estado: "Pendiente", total: o.total, descripcion: o.descripcion });
      const orden = await Orden.create({ ...datos, userId });
      ordenId = orden._id;
      await DetalleOrdenCompra.insertMany(
        o.trabajos.map((t) => {
          const esLateral = claveDe(t.labor).startsWith("laterales");
          const esTecho = claveDe(t.labor).startsWith("techo");
          return {
            userId, ordenId: orden._id,
            fecha: new Date(`${o.fecha}T00:00:00.000Z`),
            clienteId: t.clienteId, fincaId: t.fincaId, laborId: t.laborId,
            tipoTrabajo: t.labor,
            laterales: esLateral ? t.plantas : 0, techo: esTecho ? t.plantas : 0,
            cantidadPlantas: t.plantas, precioUnitario: t.precioUnitario, alicuotaIva: t.alicuotaIva,
            ...calcularImportes(t.plantas, t.precioUnitario, t.alicuotaIva!),
            pagoPorPlanta: null, equipo: [], costoPersonal: null,
            observaciones: [t.observaciones, `Importado de la planilla (fila ${t.fila})`].filter(Boolean).join(" · "),
          };
        })
      );
      await recalcularOrden(orden._id, userId);
      await syncOrdenMovement(orden);
      creadas.push(o.numero);
    } catch (error) {
      // Si falló a mitad de camino, se deshace esa orden para no dejarla incompleta.
      if (ordenId) {
        await DetalleOrdenCompra.deleteMany({ userId, ordenId });
        await Orden.deleteOne({ _id: ordenId, userId });
      }
      fallidas.push({ numero: o.numero, motivo: error instanceof Error ? error.message : "Error desconocido" });
    }
  }
  if (plan.cobranza) {
    const r = await ejecutarCobranza(plan.cobranza, userId);
    creadas.push(...r.creadas);
    fallidas.push(...r.fallidas);
  }
  return { creadas, fallidas };
};
