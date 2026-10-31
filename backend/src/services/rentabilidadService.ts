import { Types } from "mongoose";
import DetalleOrdenCompra from "../Models/DetalleOrdenCompra";
import Mantenimiento from "../Models/Mantenimiento";
import Combustible from "../Models/Combustible";
import BienDeUso from "../Models/BienDeUso";
import { Cliente, Finca, Maquina } from "../Models/catalogos";
import { round2 } from "../utils/validation";
import { amortizacionDelAnio } from "./gananciasService";

// Rentabilidad operativa por máquina y por finca, con los registros de la operación:
//   ingresos = neto (sin IVA) de los trabajos de la máquina;
//   costos directos = pago al equipo + combustible + mantenimientos de la máquina;
//   amortización = parte proporcional de la máquina como bien de uso (no es salida de dinero).
// Las compras (registro fiscal) no se suman para no contar dos veces el mismo gasto.

interface FilaMaquina {
  maquinaId: string | null;
  nombre: string;
  codigo: string;
  tipo: string;
  trabajos: number;
  plantas: number;
  ingresos: number;
  costoPersonal: number;
  trabajosSinTarifa: number;
  combustible: number;
  combustibleEstimado: number;
  litros: number;
  mantenimiento: number;
  mantenimientos: number;
  costosDirectos: number;
  margenOperativo: number;
  margenPorcentaje: number | null;
  amortizacion: number;
  margenFinal: number;
  ingresoPorPlanta: number | null;
  costoPorPlanta: number | null;
}

const clave = (id: unknown) => (id ? String(id) : "sin");
const normal = (t: unknown) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Amortización de un bien entre dos fechas, mes por mes (cuota anual / 12). */
const amortizacionPeriodo = (b: { fechaAlta: Date; fechaBaja?: Date | null; valorOrigen: number; vidaUtilAnios: number }, desde: Date, hasta: Date) => {
  let total = 0;
  for (let d = new Date(Date.UTC(desde.getUTCFullYear(), desde.getUTCMonth(), 1)); d < hasta; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) {
    total += amortizacionDelAnio(b, d.getUTCFullYear()).cuota / 12;
  }
  return round2(total);
};

export const calcularRentabilidad = async (userId: string, desde: Date, hasta: Date) => {
  const uid = new Types.ObjectId(userId);
  const rango = { $gte: desde, $lt: hasta };
  const [maquinas, trabajos, mantenimientos, cargas, bienes, sinFecha] = await Promise.all([
    Maquina.find({ userId: uid }).lean<Array<{ _id: Types.ObjectId; nombre: string; patente?: string; tipo?: string; activo?: boolean }>>(),
    DetalleOrdenCompra.find({ userId: uid, fecha: rango }).select("fecha maquinaId fincaId clienteId cantidadPlantas neto costoPersonal pagoPorPlanta equipo").lean(),
    Mantenimiento.find({ userId: uid, fecha: rango }).select("fecha maquinaId importe").lean(),
    Combustible.find({ userId: uid, fecha: rango }).select("fecha maquinaId equipo litros total").lean(),
    BienDeUso.find({ userId: uid, maquinaId: { $exists: true } }).lean(),
    DetalleOrdenCompra.countDocuments({ userId: uid, fecha: { $exists: false } }),
  ]);

  const filas = new Map<string, FilaMaquina>();
  const fila = (id: unknown): FilaMaquina => {
    const k = clave(id);
    let f = filas.get(k);
    if (!f) {
      const m = maquinas.find((x) => String(x._id) === k);
      f = {
        maquinaId: m ? k : null, nombre: m?.nombre ?? "Sin máquina asignada", codigo: m?.patente ?? "", tipo: m?.tipo ?? "",
        trabajos: 0, plantas: 0, ingresos: 0, costoPersonal: 0, trabajosSinTarifa: 0, combustible: 0, combustibleEstimado: 0, litros: 0,
        mantenimiento: 0, mantenimientos: 0, costosDirectos: 0, margenOperativo: 0, margenPorcentaje: null, amortizacion: 0, margenFinal: 0,
        ingresoPorPlanta: null, costoPorPlanta: null,
      };
      filas.set(k, f);
    }
    return f;
  };
  // Las máquinas activas aparecen aunque no tengan movimientos en el período.
  for (const m of maquinas) if (m.activo !== false) fila(m._id);

  for (const t of trabajos) {
    const f = fila(t.maquinaId);
    f.trabajos += 1;
    f.plantas += t.cantidadPlantas ?? 0;
    f.ingresos += t.neto ?? 0;
    if (t.costoPersonal === null || t.costoPersonal === undefined) f.trabajosSinTarifa += 1;
    else f.costoPersonal += t.costoPersonal;
  }
  for (const m of mantenimientos) {
    const f = fila(m.maquinaId);
    f.mantenimiento += m.importe ?? 0;
    f.mantenimientos += 1;
  }

  // Combustible: por máquina asignada; las cargas viejas sin máquina se asocian si el equipo
  // escrito contiene el código de una máquina (por ejemplo "PHT005") y se marcan como estimadas.
  let combustibleSinAsignar = 0;
  let litrosSinAsignar = 0;
  for (const c of cargas) {
    let id: unknown = c.maquinaId;
    let estimado = false;
    if (!id) {
      const texto = normal(c.equipo);
      const coincide = maquinas.find((m) => m.patente && texto.includes(normal(m.patente)));
      if (coincide) {
        id = coincide._id;
        estimado = true;
      }
    }
    if (!id) {
      combustibleSinAsignar += c.total ?? 0;
      litrosSinAsignar += c.litros ?? 0;
      continue;
    }
    const f = fila(id);
    f.combustible += c.total ?? 0;
    f.litros += c.litros ?? 0;
    if (estimado) f.combustibleEstimado += c.total ?? 0;
  }

  for (const b of bienes) fila(b.maquinaId).amortizacion += amortizacionPeriodo(b, desde, hasta);

  const resultado = [...filas.values()].map((f) => {
    const costosDirectos = round2(f.costoPersonal + f.combustible + f.mantenimiento);
    const margenOperativo = round2(f.ingresos - costosDirectos);
    return {
      ...f,
      ingresos: round2(f.ingresos), costoPersonal: round2(f.costoPersonal), combustible: round2(f.combustible), combustibleEstimado: round2(f.combustibleEstimado),
      litros: round2(f.litros), mantenimiento: round2(f.mantenimiento), amortizacion: round2(f.amortizacion),
      costosDirectos, margenOperativo,
      margenPorcentaje: f.ingresos > 0 ? round2((margenOperativo / f.ingresos) * 100) : null,
      margenFinal: round2(margenOperativo - f.amortizacion),
      ingresoPorPlanta: f.plantas > 0 ? round2(f.ingresos / f.plantas) : null,
      costoPorPlanta: f.plantas > 0 ? round2(costosDirectos / f.plantas) : null,
    };
  }).sort((a, b) => (a.maquinaId === null ? 1 : b.maquinaId === null ? -1 : b.ingresos - a.ingresos));

  // Por finca: ingresos y pago al equipo (el combustible y el mantenimiento son de la máquina, no de la finca).
  const fincaIds = [...new Set(trabajos.map((t) => t.fincaId).filter(Boolean).map(String))];
  const clienteIds = [...new Set(trabajos.map((t) => t.clienteId).filter(Boolean).map(String))];
  const [fincas, clientes] = await Promise.all([
    Finca.find({ userId: uid, _id: { $in: fincaIds } }).lean<Array<{ _id: Types.ObjectId; nombre: string; clienteId?: Types.ObjectId }>>(),
    Cliente.find({ userId: uid, _id: { $in: clienteIds } }).lean<Array<{ _id: Types.ObjectId; nombre: string }>>(),
  ]);
  const nombreFinca = new Map(fincas.map((f) => [String(f._id), f.nombre]));
  const nombreCliente = new Map(clientes.map((c) => [String(c._id), c.nombre]));
  const porFinca = new Map<string, { finca: string; cliente: string; trabajos: number; plantas: number; ingresos: number; costoPersonal: number; sinTarifa: number }>();
  for (const t of trabajos) {
    const k = `${clave(t.fincaId)}|${clave(t.clienteId)}`;
    const f = porFinca.get(k) ?? { finca: nombreFinca.get(String(t.fincaId)) ?? "Sin finca", cliente: nombreCliente.get(String(t.clienteId)) ?? "", trabajos: 0, plantas: 0, ingresos: 0, costoPersonal: 0, sinTarifa: 0 };
    f.trabajos += 1;
    f.plantas += t.cantidadPlantas ?? 0;
    f.ingresos += t.neto ?? 0;
    if (t.costoPersonal === null || t.costoPersonal === undefined) f.sinTarifa += 1;
    else f.costoPersonal += t.costoPersonal;
    porFinca.set(k, f);
  }
  const fincasResultado = [...porFinca.values()].map((f) => ({
    ...f, ingresos: round2(f.ingresos), costoPersonal: round2(f.costoPersonal), margenDirecto: round2(f.ingresos - f.costoPersonal),
    ingresoPorPlanta: f.plantas > 0 ? round2(f.ingresos / f.plantas) : null,
  })).sort((a, b) => b.ingresos - a.ingresos);

  // Evolución mensual (todas las máquinas).
  const mensual = new Map<string, { periodo: string; ingresos: number; costos: number }>();
  const mes = (d: Date) => new Date(d).toISOString().slice(0, 7);
  const sumar = (p: string, k: "ingresos" | "costos", v: number) => {
    const x = mensual.get(p) ?? { periodo: p, ingresos: 0, costos: 0 };
    x[k] += v;
    mensual.set(p, x);
  };
  for (const t of trabajos) if (t.fecha) { sumar(mes(t.fecha), "ingresos", t.neto ?? 0); sumar(mes(t.fecha), "costos", t.costoPersonal ?? 0); }
  for (const c of cargas) sumar(mes(c.fecha), "costos", c.total ?? 0);
  for (const m of mantenimientos) sumar(mes(m.fecha), "costos", m.importe ?? 0);

  const total = (k: keyof FilaMaquina) => round2(resultado.reduce((s, f) => s + (Number(f[k]) || 0), 0));
  const ingresos = total("ingresos");
  const costosDirectos = round2(total("costosDirectos") + combustibleSinAsignar);
  const avisos: string[] = [];
  const sinTarifa = resultado.reduce((s, f) => s + f.trabajosSinTarifa, 0);
  if (sinTarifa) avisos.push(`${sinTarifa} ${sinTarifa === 1 ? "trabajo no tiene" : "trabajos no tienen"} pago por planta definido en la labor: su costo de personal no se está sumando.`);
  const estimado = total("combustibleEstimado");
  if (estimado) avisos.push(`Parte del combustible se asoció por el nombre del equipo (marcado como estimado). Para que sea exacto, elegí la máquina en cada carga.`);
  if (combustibleSinAsignar) avisos.push(`Hay combustible sin máquina asignada (${combustibleSinAsignar.toLocaleString("es-AR", { style: "currency", currency: "ARS" })}): se resta del total general pero no de ninguna máquina.`);
  if (sinFecha) avisos.push(`${sinFecha} ${sinFecha === 1 ? "trabajo anterior no tiene" : "trabajos anteriores no tienen"} fecha y no entran en ningún período.`);
  if (!bienes.length) avisos.push("Las máquinas no están cargadas como bienes de uso (Impuestos → Ganancias): no se calcula la amortización.");

  return {
    desde, hasta, avisos,
    maquinas: resultado,
    fincas: fincasResultado,
    mensual: [...mensual.values()].sort((a, b) => a.periodo.localeCompare(b.periodo)).map((x) => ({ ...x, ingresos: round2(x.ingresos), costos: round2(x.costos), margen: round2(x.ingresos - x.costos) })),
    combustibleSinAsignar: round2(combustibleSinAsignar),
    litrosSinAsignar: round2(litrosSinAsignar),
    totales: {
      ingresos, costosDirectos,
      costoPersonal: total("costoPersonal"), combustible: round2(total("combustible") + combustibleSinAsignar), mantenimiento: total("mantenimiento"),
      margenOperativo: round2(ingresos - costosDirectos),
      margenPorcentaje: ingresos > 0 ? round2(((ingresos - costosDirectos) / ingresos) * 100) : null,
      amortizacion: total("amortizacion"),
      plantas: total("plantas"),
    },
  };
};
