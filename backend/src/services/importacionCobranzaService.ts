import { Types } from "mongoose";
import Orden from "../Models/Orden";
import Factura from "../Models/Factura";
import Cobro from "../Models/Cobro";
import { Cliente, CuentaBancaria } from "../Models/catalogos";
import { guardarFactura } from "./facturaService";
import { guardarCobro } from "./cobroService";
import { round2 } from "../utils/validation";
import type { Celda, Hojas } from "../utils/xlsx";

// Importación de FACTURAS, COBROS y RETENCIONES de la planilla de control.
// Usa los mismos servicios que la pantalla (guardarFactura / guardarCobro), así que
// valida igual: saldos, que lo aplicado sume el bruto, cuenta bancaria, etc.

const claveDe = (t: unknown) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const texto = (v: Celda) => (v === null ? "" : String(v).trim());
const numero = (v: Celda) => (typeof v === "number" ? v : v === null || v === "" ? null : Number(String(v).replace(/\./g, "").replace(",", ".")));
const dinero = (n: number) => `$ ${n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fechaPlanilla = (valor: Celda): string | null => {
  if (typeof valor === "number" && valor > 20000 && valor < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.round(valor) * 86400000).toISOString().slice(0, 10);
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(valor ?? "").trim());
  if (!m) return null;
  const f = new Date(Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1])));
  return f.getUTCDate() === Number(m[1]) ? f.toISOString().slice(0, 10) : null;
};

const encabezado = (filas: Celda[][], primera: string) => {
  const i = filas.findIndex((f) => f.some((c) => claveDe(c) === claveDe(primera)));
  if (i < 0) return null;
  const cols = new Map<string, number>();
  filas[i].forEach((c, j) => c !== null && cols.set(claveDe(c), j));
  const col = (...nombres: string[]) => {
    for (const n of nombres) { const j = cols.get(claveDe(n)); if (j !== undefined) return j; }
    for (const [k, j] of cols) if (nombres.some((n) => k.startsWith(claveDe(n)))) return j;
    return -1;
  };
  return { fila: i, col };
};

export interface FacturaPlan {
  fila: number;
  numero: string;
  fecha: string;
  cliente: string;
  ocNumero: string;
  neto: number;
  iva: number;
  total: number;
  estadoPlanilla: string;
  accion: "crear" | "existe" | "error";
  errores: string[];
  avisos: string[];
  clienteId?: string;
}

export interface CobroPlan {
  fila: number;
  numeroOrdenPago: string;
  fecha: string;
  cliente: string;
  facturas: string[];
  bruto: number;
  aplicaciones: Array<{ factura: string; importe: number }>;
  retenciones: Array<{ tipo: string; importe: number; certificado: string; factura: string }>;
  transferencia: number;
  cuenta: string;
  accion: "crear" | "existe" | "error";
  errores: string[];
  avisos: string[];
  clienteId?: string;
  cuentaId?: string;
}

export interface PlanCobranza {
  facturas: FacturaPlan[];
  cobros: CobroPlan[];
  avisos: string[];
}

/** ordenesImportadas: números de OC que se van a crear en esta misma importación. */
export const analizarCobranza = async (hojas: Hojas, userId: string, ordenesImportadas: Set<string>): Promise<PlanCobranza | null> => {
  const hoja = (n: string) => { const k = Object.keys(hojas).find((x) => claveDe(x) === claveDe(n)); return k ? hojas[k] : null; };
  const hFac = hoja("FACTURAS");
  const hCob = hoja("COBROS");
  const hRet = hoja("RETENCIONES");
  if (!hFac && !hCob) return null;

  const [clientes, cuentas, ordenes, facturasDb, cobrosDb] = await Promise.all([
    Cliente.find({ userId }).lean<Array<{ _id: Types.ObjectId; nombre: string }>>(),
    CuentaBancaria.find({ userId }).lean<Array<{ _id: Types.ObjectId; banco: string; numero: string }>>(),
    Orden.find({ userId }).select("numero").lean<Array<{ numero: string }>>(),
    Factura.find({ userId }).lean(),
    Cobro.find({ userId }).select("numeroOrdenPago").lean<Array<{ numeroOrdenPago: string }>>(),
  ]);
  const clientePorClave = new Map(clientes.map((c) => [claveDe(c.nombre), c]));
  const cuentaPorClave = new Map(cuentas.map((c) => [claveDe(`${c.banco} ${c.numero}`), c]));
  const ocExiste = new Set([...ordenes.map((o) => claveDe(o.numero)), ...ordenesImportadas]);
  const facturaDb = new Map(facturasDb.map((f) => [claveDe(f.numero), f]));
  const opExiste = new Set(cobrosDb.map((c) => claveDe(c.numeroOrdenPago)));
  const avisos: string[] = [];

  // ---------- FACTURAS ----------
  const facturas: FacturaPlan[] = [];
  if (hFac) {
    const e = encabezado(hFac, "N.º factura");
    if (!e) avisos.push("La hoja FACTURAS no tiene la columna «N.º factura»: no se importa.");
    else {
      const c = { num: e.col("N.º factura"), fecha: e.col("Fecha"), oc: e.col("OC vinculada", "OC"), cli: e.col("Cliente"), neto: e.col("Neto"), iva: e.col("IVA"), total: e.col("Total"), estado: e.col("Estado") };
      for (let i = e.fila + 1; i < hFac.length; i++) {
        const f = hFac[i] ?? [];
        const num = texto(f[c.num]);
        if (!num) continue;
        const p: FacturaPlan = {
          fila: i + 1, numero: num, fecha: fechaPlanilla(f[c.fecha]) ?? "", cliente: texto(f[c.cli]), ocNumero: c.oc >= 0 ? texto(f[c.oc]) : "",
          neto: numero(f[c.neto]) ?? NaN, iva: numero(f[c.iva]) ?? NaN, total: numero(f[c.total]) ?? NaN, estadoPlanilla: c.estado >= 0 ? texto(f[c.estado]) : "",
          accion: "crear", errores: [], avisos: [],
        };
        if (!p.fecha) p.errores.push(`Fila ${p.fila}: la fecha no es válida.`);
        const cliente = clientePorClave.get(claveDe(p.cliente));
        if (!cliente) p.errores.push(`Fila ${p.fila}: el cliente «${p.cliente}» no está cargado en Configuración.`);
        else { p.clienteId = String(cliente._id); p.cliente = cliente.nombre; }
        if (!(p.total > 0) || !Number.isFinite(p.neto) || !Number.isFinite(p.iva)) p.errores.push(`Fila ${p.fila}: los importes no son válidos.`);
        else if (Math.abs(p.neto + p.iva - p.total) > 0.05) p.errores.push(`Fila ${p.fila}: neto + IVA (${dinero(p.neto + p.iva)}) no da el total (${dinero(p.total)}).`);
        if (!p.ocNumero) p.avisos.push("No tiene OC vinculada: se carga sin orden de compra y la podés asignar después.");
        else if (!ocExiste.has(claveDe(p.ocNumero))) p.errores.push(`La OC ${p.ocNumero} no existe ni se importa en esta planilla.`);
        if (facturaDb.has(claveDe(num))) p.accion = "existe";
        else if (p.errores.length) p.accion = "error";
        facturas.push(p);
      }
    }
  }
  const facturaPlan = new Map(facturas.map((f) => [claveDe(f.numero), f]));

  // ---------- RETENCIONES (certificados de IVA por factura) ----------
  const certificados = new Map<string, Array<{ factura: string; importe: number; certificado: string }>>();
  if (hRet) {
    const e = encabezado(hRet, "Orden de pago");
    if (e) {
      const c = { op: e.col("Orden de pago"), fac: e.col("Factura"), cert: e.col("Certificado"), imp: e.col("IVA retenido") };
      for (let i = e.fila + 1; i < hRet.length; i++) {
        const f = hRet[i] ?? [];
        const op = texto(f[c.op]);
        const imp = c.imp >= 0 ? numero(f[c.imp]) : null;
        if (!op || !imp) continue;
        const lista = certificados.get(claveDe(op)) ?? [];
        lista.push({ factura: c.fac >= 0 ? texto(f[c.fac]) : "", importe: imp, certificado: c.cert >= 0 ? texto(f[c.cert]) : "" });
        certificados.set(claveDe(op), lista);
      }
    }
  }

  // ---------- COBROS ----------
  const cobros: CobroPlan[] = [];
  if (hCob) {
    const e = encabezado(hCob, "Orden de pago");
    if (!e) avisos.push("La hoja COBROS no tiene la columna «Orden de pago»: no se importa.");
    else {
      const c = {
        fecha: e.col("Fecha"), op: e.col("Orden de pago"), cli: e.col("Cliente"), fac: e.col("Facturas"), bruto: e.col("Bruto OP", "Bruto"),
        iibb: e.col("IIBB"), gan: e.col("Ganancias"), iva: e.col("IVA retenido"), suss: e.col("SUSS"), transf: e.col("Transferencia banco", "Transferencia"), banco: e.col("Banco / cuenta", "Banco"),
      };
      // Saldo de cada factura a medida que se aplican los cobros de la planilla (en orden).
      const saldo = new Map<string, number>();
      const totalFactura = (n: string) => facturaPlan.get(claveDe(n))?.total ?? facturaDb.get(claveDe(n))?.total;
      for (let i = e.fila + 1; i < hCob.length; i++) {
        const f = hCob[i] ?? [];
        const op = texto(f[c.op]);
        if (!op) continue;
        const p: CobroPlan = {
          fila: i + 1, numeroOrdenPago: op, fecha: fechaPlanilla(f[c.fecha]) ?? "", cliente: texto(f[c.cli]),
          facturas: texto(f[c.fac]).split(/\s*[+,;]\s*/).filter(Boolean), bruto: numero(f[c.bruto]) ?? NaN,
          aplicaciones: [], retenciones: [], transferencia: numero(f[c.transf]) ?? NaN, cuenta: c.banco >= 0 ? texto(f[c.banco]) : "",
          accion: "crear", errores: [], avisos: [],
        };
        if (!p.fecha) p.errores.push(`Fila ${p.fila}: la fecha no es válida.`);
        const cliente = clientePorClave.get(claveDe(p.cliente));
        if (cliente) { p.clienteId = String(cliente._id); p.cliente = cliente.nombre; }
        else p.errores.push(`Fila ${p.fila}: el cliente «${p.cliente}» no está cargado en Configuración.`);
        if (p.cuenta) {
          const cuenta = cuentaPorClave.get(claveDe(p.cuenta));
          if (cuenta) p.cuentaId = String(cuenta._id);
          else p.avisos.push(`La cuenta «${p.cuenta}» no está en Configuración: se guarda solo como texto.`);
        }
        if (!(p.bruto > 0)) p.errores.push(`Fila ${p.fila}: el bruto no es válido.`);
        if (!p.facturas.length) p.errores.push(`Fila ${p.fila}: no indica qué facturas paga.`);

        // Reparto del bruto entre las facturas, en el orden en que figuran (cada una hasta su saldo).
        let resto = p.bruto;
        for (const num of p.facturas) {
          const total = totalFactura(num);
          const fp = facturaPlan.get(claveDe(num));
          if (total === undefined) { p.errores.push(`La factura ${num} no existe ni se importa.`); continue; }
          if (fp && fp.accion === "error") { p.errores.push(`La factura ${num} tiene errores y no se importa.`); continue; }
          const disponible = saldo.get(claveDe(num)) ?? total;
          const importe = round2(Math.min(disponible, Math.max(0, resto)));
          if (importe > 0) p.aplicaciones.push({ factura: num, importe });
          saldo.set(claveDe(num), round2(disponible - importe));
          resto = round2(resto - importe);
        }
        if (resto > 0.01) p.errores.push(`El bruto supera en ${dinero(resto)} el saldo de las facturas indicadas.`);
        const sumaFacturas = round2(p.facturas.reduce((s, n) => s + (totalFactura(n) ?? 0), 0));
        if (p.bruto > 0 && sumaFacturas - p.bruto > 0.01 && !p.errores.length) {
          const parcial = p.aplicaciones.filter((a) => a.importe < (totalFactura(a.factura) ?? 0) - 0.01).map((a) => a.factura);
          p.avisos.push(`El bruto (${dinero(p.bruto)}) es menor que las facturas (${dinero(sumaFacturas)}): se aplica completo en orden y queda saldo en ${parcial.join(", ") || "la última"} (${dinero(round2(sumaFacturas - p.bruto))}). Confirmá que fue un pago parcial.`);
        }

        // Retenciones: IIBB, Ganancias y SUSS por OP; IVA por certificado si la hoja RETENCIONES coincide.
        const agregar = (tipo: string, col: number) => { const v = col >= 0 ? numero(f[col]) : null; if (v && v > 0) p.retenciones.push({ tipo, importe: round2(v), certificado: "", factura: "" }); };
        agregar("IIBB", c.iibb); agregar("Ganancias", c.gan); agregar("SUSS", c.suss);
        const ivaCol = c.iva >= 0 ? numero(f[c.iva]) ?? 0 : 0;
        const certs = certificados.get(claveDe(op)) ?? [];
        const sumaCerts = round2(certs.reduce((s, x) => s + x.importe, 0));
        if (certs.length && Math.abs(sumaCerts - ivaCol) <= 0.05) {
          for (const x of certs) p.retenciones.push({ tipo: "IVA", importe: round2(x.importe), certificado: x.certificado, factura: p.aplicaciones.some((a) => claveDe(a.factura) === claveDe(x.factura)) ? x.factura : "" });
        } else if (ivaCol > 0) {
          p.retenciones.push({ tipo: "IVA", importe: round2(ivaCol), certificado: "", factura: "" });
          if (certs.length) p.avisos.push(`La retención de IVA en COBROS (${dinero(ivaCol)}) no coincide con los certificados de RETENCIONES (${dinero(sumaCerts)}): se usa el importe de COBROS sin certificado.`);
        }
        const descuentos = round2(p.retenciones.reduce((s, r) => s + r.importe, 0));
        if (Number.isFinite(p.transferencia) && Math.abs(p.bruto - descuentos - p.transferencia) > 0.05)
          p.errores.push(`Control: bruto − retenciones = ${dinero(round2(p.bruto - descuentos))}, pero la transferencia dice ${dinero(p.transferencia)}.`);

        if (opExiste.has(claveDe(op))) p.accion = "existe";
        else if (p.errores.length) p.accion = "error";
        cobros.push(p);
      }
      if (cobros.some((x) => x.accion === "crear")) avisos.push("La fecha de COBROS se toma como fecha de pago y de acreditación en el banco. Si la acreditación fue otro día, corregila después en cada orden de pago.");
    }
  }

  // Estado esperado vs. planilla (solo informativo: el sistema lo calcula con los cobros).
  const cobradoPorFactura = new Map<string, number>();
  for (const cb of cobros.filter((x) => x.accion !== "error")) for (const a of cb.aplicaciones) cobradoPorFactura.set(claveDe(a.factura), (cobradoPorFactura.get(claveDe(a.factura)) ?? 0) + a.importe);
  for (const fp of facturas) {
    if (!fp.estadoPlanilla || !(fp.total > 0)) continue;
    const cob = cobradoPorFactura.get(claveDe(fp.numero)) ?? 0;
    const calc = cob >= fp.total - 0.01 ? "pagada" : cob > 0.01 ? "parcial" : "pendiente";
    if (claveDe(fp.estadoPlanilla) !== calc) fp.avisos.push(`La planilla dice «${fp.estadoPlanilla}», pero con los cobros importados queda ${calc} (cobrado ${dinero(round2(cob))}).`);
  }

  return { facturas, cobros, avisos };
};

export const ejecutarCobranza = async (plan: PlanCobranza, userId: string) => {
  const creadas: string[] = [];
  const fallidas: Array<{ numero: string; motivo: string }> = [];
  const uid = new Types.ObjectId(userId);
  const motivo = (e: unknown) => (e instanceof Error ? e.message : "Error desconocido");

  for (const f of plan.facturas.filter((x) => x.accion === "crear")) {
    try {
      const orden = f.ocNumero ? await Orden.findOne({ userId: uid, numero: f.ocNumero }).select("_id") : null;
      if (f.ocNumero && !orden) throw new Error(`La OC ${f.ocNumero} no se encontró.`);
      await guardarFactura(userId, {
        numero: f.numero, fecha: f.fecha, clienteId: f.clienteId, ordenId: orden?._id, neto: f.neto, iva: f.iva, total: f.total,
        observaciones: `Importada de la planilla (fila ${f.fila})`,
      });
      creadas.push(`Factura ${f.numero}`);
    } catch (e) { fallidas.push({ numero: `Factura ${f.numero}`, motivo: motivo(e) }); }
  }

  for (const c of plan.cobros.filter((x) => x.accion === "crear")) {
    try {
      const numeros = [...c.aplicaciones.map((a) => a.factura), ...c.retenciones.map((r) => r.factura).filter(Boolean)];
      const facturas = await Factura.find({ userId: uid, numero: { $in: numeros } }).select("_id numero").lean();
      const idDe = (n: string) => facturas.find((f) => claveDe(f.numero) === claveDe(n))?._id;
      if (c.aplicaciones.some((a) => !idDe(a.factura))) throw new Error("Alguna factura de la orden de pago no se pudo importar.");
      await guardarCobro(userId, {
        numeroOrdenPago: c.numeroOrdenPago, fecha: c.fecha, estado: "Acreditado", fechaAcreditacion: c.fecha,
        clienteId: c.clienteId, cuentaId: c.cuentaId, banco: c.cuentaId ? undefined : c.cuenta,
        importeBruto: c.bruto,
        aplicaciones: c.aplicaciones.map((a) => ({ facturaId: idDe(a.factura), importe: a.importe })),
        retenciones: c.retenciones.map((r) => ({ tipo: r.tipo, importe: r.importe, certificado: r.certificado, facturaId: r.factura ? idDe(r.factura) : undefined })),
        transferencia: c.transferencia,
        observaciones: `Importada de la planilla (fila ${c.fila})`,
      });
      creadas.push(`OP ${c.numeroOrdenPago}`);
    } catch (e) { fallidas.push({ numero: `OP ${c.numeroOrdenPago}`, motivo: motivo(e) }); }
  }
  return { creadas, fallidas };
};
