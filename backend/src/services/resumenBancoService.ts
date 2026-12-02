import { Types } from "mongoose";
import MovimientoBancario, { type CategoriaMovimiento } from "../Models/MovimientoBancario";
import Combustible from "../Models/Combustible";
import Cobro from "../Models/Cobro";
import { CuentaBancaria, Empresa, Maquina } from "../Models/catalogos";
import { leerTextoPdf } from "../utils/pdfTexto";
import { DatosInvalidosError, digitosCuit, round2 } from "../utils/validation";
import { ajustarCargasAlPago, registrarCarga } from "./combustibleService";

// ======================================================================
// Resumen del banco (Banco Macro, "Últimos Movimientos" en PDF).
// Un único lugar para: leer el PDF, clasificar los movimientos, guardarlos sin
// duplicar, cruzarlos con cobros y cargas de combustible, y proponer cargas nuevas.
// ======================================================================

export interface MovimientoLeido {
  fecha: string; // YYYY-MM-DD
  referencia: string;
  causal: string;
  concepto: string;
  importe: number;
  saldo: number;
  categoria: CategoriaMovimiento;
  subtipo: string;
  contraparte: string;
}

export interface ResumenLeido {
  banco: "Banco Macro";
  numeroCuenta: string;
  cuitTitular: string;
  titular: string;
  desde: string;
  hasta: string;
  movimientos: MovimientoLeido[];
}

const numeroAr = (s: string) => Number(s.replace(/\$/g, "").replace(/\s/g, "").replace(/\./g, "").replace(",", "."));

// ---------------- Clasificación ----------------
// Las reglas van en orden: gana la primera que coincide. Para sumar una regla nueva, agregarla acá.
const REGLAS: Array<{ categoria: CategoriaMovimiento; patron: RegExp; signo?: "debito" | "credito" }> = [
  { categoria: "impuestoCheque", patron: /DBCR\s*25413/i },
  { categoria: "retencionIibb", patron: /RET\.?\s*IIBB/i },
  { categoria: "impuestoAfip", patron: /\bAFIP\b|\bARCA\b/i, signo: "debito" },
  { categoria: "sueldos", patron: /PAGO\s+REMUNERACIONES/i },
  { categoria: "combustible", patron: /LA\s+RED\s+SA|VERACRUZ\s+YPF|PETROLERA\s*ANVA/i, signo: "debito" },
  { categoria: "gastoBancario", patron: /COMISI|DEBITO\s+FISCAL\s+IVA|INTER\.?\s*ADEL|SELLOS|MANT(ENIMIENTO)?\.?\s+CUENTA/i, signo: "debito" },
  { categoria: "prestamo", patron: /PRESTAMO/i },
  { categoria: "seguro", patron: /SEGURO|SEGUR\b|SEG\.\s/i, signo: "debito" },
  { categoria: "tarjeta", patron: /TARJETA\s+DE\s+CREDITO/i, signo: "debito" },
  { categoria: "retiro", patron: /RETIRO/i, signo: "debito" },
  { categoria: "cobro", patron: /TEF\s+DATANET|TRANSF|CCERR|ACREDITACION\s+CHEQUE|ELECTRON/i, signo: "credito" },
  { categoria: "transferencia", patron: /TRANSF|EGR\s+TRANSF|DEBTRF|EGRESO/i, signo: "debito" },
  { categoria: "compra", patron: /MERPAGO|^[A-Z0-9 .*]+$/i, signo: "debito" },
];

export const clasificar = (concepto: string, importe: number): { categoria: CategoriaMovimiento; subtipo: string; contraparte: string } => {
  const signo = importe < 0 ? "debito" : "credito";
  const regla = REGLAS.find((r) => r.patron.test(concepto) && (!r.signo || r.signo === signo));
  const categoria: CategoriaMovimiento = regla?.categoria ?? (signo === "credito" ? "otroIngreso" : "otroEgreso");
  const subtipo = categoria === "impuestoCheque" ? (/S\/CR/i.test(concepto) ? "credito" : "debito") : "";
  // Contraparte: el nombre que sigue a "PR" en las transferencias DATANET, o un CUIT de 11 dígitos.
  const datanet = /TEF\s+DATANET\s+PR\s+(.+)$/i.exec(concepto)?.[1];
  const cuit = /\b(2[03478]|3[034])\d{9}\b/.exec(concepto)?.[0];
  return { categoria, subtipo, contraparte: (datanet ?? (cuit ? `${cuit.slice(0, 2)}-${cuit.slice(2, 10)}-${cuit.slice(10)}` : "")).trim() };
};

// ---------------- Lectura del PDF ----------------
const FILA = /^(\d{2})\/(\d{2})\/(\d{4})\s+(\S+)\s+(\d+)\s+(.+?)\s+\$\s*(-?[\d.]+,\d{2})\s+\$\s*(-?[\d.]+,\d{2})$/;

export const leerResumenMacro = (pdf: Buffer): ResumenLeido => {
  let paginas;
  try {
    paginas = leerTextoPdf(pdf);
  } catch (e) {
    throw new DatosInvalidosError(e instanceof Error ? e.message : "No se pudo leer el PDF.");
  }
  const lineas = paginas.flat().map((l) => l.texto);
  const todo = lineas.join("\n");
  if (!/Últimos Movimientos|Ultimos Movimientos/i.test(todo) || !/CTA\.?\s*CTE|CAJA DE AHORRO/i.test(todo))
    throw new DatosInvalidosError('El PDF no parece un resumen "Últimos Movimientos" del Banco Macro. Descargalo desde Macro Online → Cuentas → Últimos movimientos → PDF.');
  const numeroCuenta = /N[úu]mero\s+(\d{6,})/i.exec(todo)?.[1] ?? "";
  const empresa = /Empresa:\s*(\d{11})\s*-\s*(.+)/i.exec(todo);
  const movimientos: MovimientoLeido[] = [];
  for (const l of lineas) {
    const m = FILA.exec(l);
    if (!m) continue;
    const [, d, mes, a, referencia, causal, concepto, imp, saldo] = m;
    const importe = numeroAr(imp);
    movimientos.push({ fecha: `${a}-${mes}-${d}`, referencia, causal, concepto: concepto.trim(), importe, saldo: numeroAr(saldo), ...clasificar(concepto, importe) });
  }
  if (!movimientos.length) throw new DatosInvalidosError("No se encontraron movimientos en el PDF.");
  const fechas = movimientos.map((x) => x.fecha).sort();
  return { banco: "Banco Macro", numeroCuenta, cuitTitular: empresa?.[1] ?? "", titular: empresa?.[2]?.trim() ?? "", desde: fechas[0], hasta: fechas[fechas.length - 1], movimientos };
};

// ---------------- Reglas de combustible ----------------
// Equipo y precio de referencia por estación (los indicó el dueño). Los litros son aproximados
// (importe ÷ precio) hasta que se corrijan con la factura.
interface Asignacion { tipo: "camioneta" | "tractor" | "maquina"; equipo: string; patente?: string; parte: number }
const REGLAS_COMBUSTIBLE: Array<{ estacion: string; patron: RegExp; precioLitro: number; asignar: (importe: number) => Asignacion[] }> = [
  {
    estacion: "SA Veracruz YPF",
    patron: /VERACRUZ\s+YPF/i,
    precioLitro: 2579,
    asignar: (importe) => (importe <= 250000 ? [{ tipo: "camioneta", equipo: "Amarok", parte: 1 }] : [{ tipo: "maquina", equipo: "Varias máquinas", parte: 1 }]),
  },
  { estacion: "Petrolera Anva", patron: /PETROLERA\s*ANVA/i, precioLitro: 2579, asignar: () => [{ tipo: "maquina", equipo: "PHT006", patente: "PHT006", parte: 1 }] },
  {
    estacion: "La Red SA",
    patron: /LA\s+RED\s+SA/i,
    precioLitro: 2447,
    asignar: () => ["PHDL001", "PHT005", "PHT003"].map((p) => ({ tipo: "maquina" as const, equipo: p, patente: p, parte: 1 / 3 })),
  },
];

const fmt = (n: number) => n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Propone las cargas de un pago a una estación, según las reglas. */
const proponerCargas = (mov: { _id?: Types.ObjectId; fecha: Date | string; referencia: string; concepto: string; importe: number }, maquinas: Array<{ _id: Types.ObjectId; nombre: string; patente: string }>) => {
  const regla = REGLAS_COMBUSTIBLE.find((r) => r.patron.test(mov.concepto));
  if (!regla) return null;
  const pagado = Math.abs(mov.importe);
  const asignaciones = regla.asignar(pagado);
  return {
    estacion: regla.estacion,
    precioLitro: regla.precioLitro,
    cargas: asignaciones.map((a, i) => {
      const maq = a.patente ? maquinas.find((m) => m.patente.toUpperCase() === a.patente || m.nombre.toUpperCase().includes(a.patente!)) : undefined;
      // La última parte absorbe el redondeo para que la suma dé el pago exacto.
      const parte = i === asignaciones.length - 1 ? round2(pagado - round2(pagado * a.parte) * (asignaciones.length - 1)) : round2(pagado * a.parte);
      return {
        tipo: a.tipo,
        equipo: maq?.nombre ?? a.equipo,
        maquinaId: maq ? String(maq._id) : undefined,
        importe: parte,
        litros: round2(parte / regla.precioLitro),
        observaciones: `Desde resumen Banco Macro: ${regla.estacion} $${fmt(pagado)} (ref. ${mov.referencia})${asignaciones.length > 1 ? `, parte ${i + 1} de ${asignaciones.length}` : ""}. Litros aproximados con precio de referencia $${fmt(regla.precioLitro)}/l.`,
      };
    }),
  };
};

// ---------------- Análisis e importación ----------------
const inicioDia = (s: string) => new Date(`${s}T00:00:00.000Z`);
const DIA = 86400000;

const cuentaDelResumen = async (userId: Types.ObjectId, numero: string) => {
  const cuentas = await CuentaBancaria.find({ userId }).lean<Array<{ _id: Types.ObjectId; banco: string; numero: string }>>();
  const solo = (s: string) => s.replace(/\D/g, "");
  return cuentas.find((c) => solo(c.numero) === solo(numero)) ?? null;
};

/** Lee el PDF y arma la vista previa: qué es nuevo, qué ya estaba, totales y cruces. No guarda nada. */
export const analizarResumen = async (userIdRaw: string, pdf: Buffer) => {
  const userId = new Types.ObjectId(userIdRaw);
  const resumen = leerResumenMacro(pdf);
  const avisos: string[] = [];
  const cuenta = await cuentaDelResumen(userId, resumen.numeroCuenta);
  if (!cuenta) avisos.push(`La cuenta ${resumen.numeroCuenta} no está cargada en Configuración → Cuentas. Cargala para poder importar el resumen.`);
  const empresa = await Empresa.findOne({ userId }).lean<{ cuit?: string }>();
  if (empresa?.cuit && resumen.cuitTitular && digitosCuit(empresa.cuit) !== resumen.cuitTitular)
    avisos.push(`El resumen es del CUIT ${resumen.cuitTitular} y la empresa está cargada con ${empresa.cuit}. Revisá que sea la cuenta correcta.`);

  const existentes = cuenta
    ? await MovimientoBancario.find({ userId, cuentaId: cuenta._id, fecha: { $gte: inicioDia(resumen.desde), $lte: inicioDia(resumen.hasta) } }).select("fecha referencia importe").lean()
    : [];
  const clave = (f: string, r: string, i: number) => `${f}|${r}|${i.toFixed(2)}`;
  const ya = new Set(existentes.map((e) => clave(e.fecha.toISOString().slice(0, 10), e.referencia, e.importe)));
  const nuevos = resumen.movimientos.filter((m) => !ya.has(clave(m.fecha, m.referencia, m.importe)));

  const porCategoria = new Map<string, { cantidad: number; importe: number }>();
  for (const m of nuevos) {
    const t = porCategoria.get(m.categoria) ?? { cantidad: 0, importe: 0 };
    t.cantidad++;
    t.importe = round2(t.importe + m.importe);
    porCategoria.set(m.categoria, t);
  }
  return {
    banco: resumen.banco,
    cuenta: cuenta ? { _id: String(cuenta._id), descripcion: `${cuenta.banco} ${cuenta.numero}` } : null,
    numeroCuenta: resumen.numeroCuenta,
    titular: resumen.titular,
    cuitTitular: resumen.cuitTitular,
    desde: resumen.desde,
    hasta: resumen.hasta,
    total: resumen.movimientos.length,
    nuevos: nuevos.length,
    repetidos: resumen.movimientos.length - nuevos.length,
    porCategoria: [...porCategoria.entries()].map(([categoria, v]) => ({ categoria, ...v })).sort((a, b) => a.importe - b.importe),
    movimientos: nuevos,
    avisos,
  };
};

/** Guarda los movimientos nuevos del resumen y los cruza con cobros y cargas de combustible. */
export const importarResumen = async (userIdRaw: string, pdf: Buffer, archivo: string) => {
  const userId = new Types.ObjectId(userIdRaw);
  const resumen = leerResumenMacro(pdf);
  const cuenta = await cuentaDelResumen(userId, resumen.numeroCuenta);
  if (!cuenta) throw new DatosInvalidosError(`La cuenta ${resumen.numeroCuenta} no está cargada en Configuración → Cuentas. Cargala primero.`);
  const ops = resumen.movimientos.map((m) => ({
    updateOne: {
      filter: { userId, cuentaId: cuenta._id, fecha: inicioDia(m.fecha), referencia: m.referencia, importe: m.importe },
      update: { $setOnInsert: { ...m, fecha: inicioDia(m.fecha), userId, cuentaId: cuenta._id, archivo } },
      upsert: true,
    },
  }));
  const r = await MovimientoBancario.bulkWrite(ops, { ordered: false });
  const cruces = await vincularMovimientos(userId, inicioDia(resumen.desde), inicioDia(resumen.hasta));
  return { desde: resumen.desde, hasta: resumen.hasta, total: resumen.movimientos.length, nuevos: r.upsertedCount, repetidos: resumen.movimientos.length - r.upsertedCount, ...cruces };
};

/**
 * Cruza los movimientos de un rango con lo ya cargado:
 *  - cobros: transferencia recibida = neto cobrado de un cobro acreditado (±7 días);
 *  - combustible: cargas que dicen "(ref. N)" en las observaciones (las cargadas desde el banco a mano).
 */
export const vincularMovimientos = async (userId: Types.ObjectId, desde: Date, hasta: Date) => {
  let cobrosVinculados = 0;
  let cargasVinculadas = 0;
  const creditos = await MovimientoBancario.find({ userId, categoria: "cobro", cobroId: { $exists: false }, fecha: { $gte: desde, $lte: hasta } });
  if (creditos.length) {
    const tomados = new Set((await MovimientoBancario.find({ userId, cobroId: { $exists: true } }).select("cobroId").lean()).map((m) => String(m.cobroId)));
    const cobros = await Cobro.find({ userId, estado: "Acreditado", medioPago: { $nin: ["Cheque", "Efectivo"] }, fechaAcreditacion: { $gte: new Date(desde.getTime() - 7 * DIA), $lte: new Date(hasta.getTime() + 7 * DIA) } }).select("netoCobrado fechaAcreditacion").lean<Array<{ _id: Types.ObjectId; netoCobrado: number; fechaAcreditacion: Date }>>();
    // Cheques depositados: un crédito del banco por el importe de un cheque en cartera (fecha cercana a la de pago).
    const conCheques = await Cobro.find({ userId, medioPago: "Cheque", "cheques.estado": "En cartera" });
    for (const mov of creditos.filter((m) => /CHEQUE|ECHEQ/i.test(m.concepto))) {
      for (const c of conCheques) {
        const ch = (c.cheques as unknown as Array<{ importe: number; fechaPago: Date; estado: string; fechaEstado?: Date }>).find(
          (x) => x.estado === "En cartera" && Math.abs(x.importe - mov.importe) <= 0.01 && mov.fecha.getTime() >= x.fechaPago.getTime() - 10 * DIA && mov.fecha.getTime() <= x.fechaPago.getTime() + 60 * DIA
        );
        if (!ch) continue;
        ch.estado = "Depositado";
        ch.fechaEstado = mov.fecha;
        c.markModified("cheques");
        await c.save();
        mov.cobroId = c._id as Types.ObjectId;
        await mov.save();
        cobrosVinculados++;
        break;
      }
    }
    for (const mov of creditos.filter((m) => !m.cobroId)) {
      const candidato = cobros
        .filter((c) => !tomados.has(String(c._id)) && Math.abs(c.netoCobrado - mov.importe) <= 0.01 && Math.abs(c.fechaAcreditacion.getTime() - mov.fecha.getTime()) <= 7 * DIA)
        .sort((a, b) => Math.abs(a.fechaAcreditacion.getTime() - mov.fecha.getTime()) - Math.abs(b.fechaAcreditacion.getTime() - mov.fecha.getTime()))[0];
      if (!candidato) continue;
      mov.cobroId = candidato._id;
      await mov.save();
      tomados.add(String(candidato._id));
      cobrosVinculados++;
    }
  }
  const pagos = await MovimientoBancario.find({ userId, categoria: "combustible", fecha: { $gte: desde, $lte: hasta } }).select("referencia fecha").lean();
  for (const p of pagos) {
    const r = await Combustible.updateMany(
      { userId, movimientoBancarioId: { $exists: false }, fecha: p.fecha, observaciones: { $regex: `\\(ref\\. ${p.referencia}\\)` } },
      { $set: { movimientoBancarioId: p._id } }
    );
    cargasVinculadas += r.modifiedCount;
  }
  return { cobrosVinculados, cargasVinculadas };
};

/** Pagos de combustible del banco sin cargas, con la propuesta de cargas según las reglas. */
export const combustiblePendiente = async (userIdRaw: string, anio?: number) => {
  const userId = new Types.ObjectId(userIdRaw);
  const filtroFecha = anio ? { fecha: { $gte: new Date(Date.UTC(anio, 0, 1)), $lt: new Date(Date.UTC(anio + 1, 0, 1)) } } : {};
  const pagos = await MovimientoBancario.find({ userId, categoria: "combustible", ...filtroFecha }).sort({ fecha: 1 }).lean();
  const conCargas = new Set((await Combustible.find({ userId, movimientoBancarioId: { $in: pagos.map((p) => p._id) } }).select("movimientoBancarioId").lean()).map((c) => String(c.movimientoBancarioId)));
  const maquinas = await Maquina.find({ userId }).select("nombre patente").lean<Array<{ _id: Types.ObjectId; nombre: string; patente: string }>>();
  return pagos
    .filter((p) => !conCargas.has(String(p._id)))
    .map((p) => ({ movimientoId: String(p._id), fecha: p.fecha, concepto: p.concepto, referencia: p.referencia, importe: Math.abs(p.importe), propuesta: proponerCargas(p, maquinas) }));
};

/** Crea las cargas propuestas para los pagos indicados (operador "Sin dato"; se puede corregir después). */
export const crearCargasDesdeBanco = async (userIdRaw: string, movimientoIds: string[]) => {
  const ids = movimientoIds.filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id));
  const pendientes = (await combustiblePendiente(userIdRaw)).filter((p) => ids.some((id) => String(id) === p.movimientoId));
  let creadas = 0;
  for (const p of pendientes) {
    if (!p.propuesta) continue;
    for (const c of p.propuesta.cargas) {
      await registrarCarga(userIdRaw, { fecha: new Date(p.fecha).toISOString().slice(0, 10), tipo: c.tipo, equipo: c.equipo, operador: "Sin dato", litros: c.litros, precioLitro: p.propuesta.precioLitro, maquinaId: c.maquinaId, observaciones: c.observaciones }, { movimientoBancarioId: new Types.ObjectId(p.movimientoId) });
      creadas++;
    }
    await ajustarCargasAlPago(userIdRaw, p.movimientoId);
  }
  return { pagos: pendientes.length, creadas };
};

/** Resumen por mes y categoría, más lo que queda por revisar. */
export const resumenBanco = async (userIdRaw: string, anio: number) => {
  const userId = new Types.ObjectId(userIdRaw);
  const desde = new Date(Date.UTC(anio, 0, 1));
  const hasta = new Date(Date.UTC(anio + 1, 0, 1));
  const [porMes, sinOrden, rango] = await Promise.all([
    MovimientoBancario.aggregate<{ _id: { mes: string; categoria: string; subtipo: string }; importe: number; cantidad: number }>([
      { $match: { userId, fecha: { $gte: desde, $lt: hasta } } },
      { $group: { _id: { mes: { $dateToString: { format: "%Y-%m", date: "$fecha" } }, categoria: "$categoria", subtipo: "$subtipo" }, importe: { $sum: "$importe" }, cantidad: { $sum: 1 } } },
    ]),
    MovimientoBancario.find({ userId, categoria: "cobro", cobroId: { $exists: false }, fecha: { $gte: desde, $lt: hasta } }).sort({ fecha: 1 }).lean(),
    MovimientoBancario.aggregate<{ _id: null; desde: Date; hasta: Date; cantidad: number }>([
      { $match: { userId, fecha: { $gte: desde, $lt: hasta } } },
      { $group: { _id: null, desde: { $min: "$fecha" }, hasta: { $max: "$fecha" }, cantidad: { $sum: 1 } } },
    ]),
  ]);
  const meses = new Set(porMes.map((r) => r._id.mes));
  const mesesFaltantes: string[] = [];
  if (rango[0]) {
    const ultimo = rango[0].hasta.toISOString().slice(0, 7);
    for (let m = 1; m <= 12; m++) {
      const p = `${anio}-${String(m).padStart(2, "0")}`;
      if (p > ultimo) break;
      if (!meses.has(p)) mesesFaltantes.push(p);
    }
  }
  return {
    anio,
    desde: rango[0]?.desde ?? null,
    hasta: rango[0]?.hasta ?? null,
    cantidad: rango[0]?.cantidad ?? 0,
    mesesFaltantes,
    porMes: porMes.map((r) => ({ mes: r._id.mes, categoria: r._id.categoria, subtipo: r._id.subtipo, importe: round2(r.importe), cantidad: r.cantidad })).sort((a, b) => a.mes.localeCompare(b.mes)),
    cobrosSinOrden: sinOrden.map((m) => ({ _id: String(m._id), fecha: m.fecha, concepto: m.concepto, contraparte: m.contraparte, importe: m.importe })),
    combustiblePendiente: await combustiblePendiente(userIdRaw, anio),
  };
};

/** Impuesto al cheque (Ley 25.413) del año, desde los movimientos del banco. */
export const impuestoChequeDelAnio = async (userId: Types.ObjectId, anio: number) => {
  const r = await MovimientoBancario.aggregate<{ _id: string; importe: number; cantidad: number }>([
    { $match: { userId, categoria: "impuestoCheque", fecha: { $gte: new Date(Date.UTC(anio, 0, 1)), $lt: new Date(Date.UTC(anio + 1, 0, 1)) } } },
    { $group: { _id: "$subtipo", importe: { $sum: "$importe" }, cantidad: { $sum: 1 } } },
  ]);
  const de = (s: string) => round2(-(r.find((x) => x._id === s)?.importe ?? 0));
  const debitos = de("debito");
  const creditos = de("credito");
  return { debitos, creditos, total: round2(debitos + creditos), cantidad: r.reduce((s, x) => s + x.cantidad, 0) };
};

/** Retenciones de IIBB del banco por mes (importe positivo). */
export const retencionesIibbBancoPorMes = async (userId: Types.ObjectId, hasta: Date) =>
  new Map(
    (
      await MovimientoBancario.aggregate<{ _id: string; importe: number }>([
        { $match: { userId, categoria: "retencionIibb", fecha: { $lt: hasta } } },
        { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$fecha" } }, importe: { $sum: "$importe" } } },
      ])
    ).map((x) => [x._id, round2(-x.importe)])
  );

// ---------------- Caja real (para el Centro de Control) ----------------
// El resumen trae el saldo después de cada movimiento, pero no el orden dentro del día.
// Saldo de cierre del día: el saldo de un movimiento tal que algún otro (o él mismo) abre el día
// en cierre − suma del día. Saldo de apertura = cierre − suma del día.
const saldosDelDia = (movs: Array<{ importe: number; saldo?: number | null }>) => {
  const suma = movs.reduce((s, m) => s + m.importe, 0);
  const conSaldo = movs.filter((m) => typeof m.saldo === "number") as Array<{ importe: number; saldo: number }>;
  for (const c of conSaldo) {
    const apertura = c.saldo - suma;
    if (conSaldo.some((m) => Math.abs(m.saldo - m.importe - apertura) < 0.011)) return { apertura: round2(apertura), cierre: round2(c.saldo) };
  }
  return null;
};

const ETIQUETAS_CAJA: Record<string, string> = {
  cobro: "Cobros de clientes", prestamo: "Préstamos", otroIngreso: "Otros ingresos",
  transferencia: "Transferencias enviadas", retiro: "Retiros de efectivo", impuestoAfip: "AFIP/ARCA", combustible: "Combustible",
  compra: "Compras con débito", sueldos: "Sueldos", impuestoCheque: "Impuesto al cheque", retencionIibb: "Retenciones de IIBB",
  seguro: "Seguros", tarjeta: "Tarjeta de crédito", gastoBancario: "Comisiones e intereses", otroEgreso: "Otros pagos",
};

/**
 * Caja según el banco: saldo inicial, lo que entró, lo que salió y el saldo final del período,
 * más el detalle por mes y por tipo. Solo cuenta lo importado de los resúmenes.
 */
export const cajaBanco = async (userIdRaw: string, anio: number, mes?: number) => {
  const userId = new Types.ObjectId(userIdRaw);
  const desdeAnio = new Date(Date.UTC(anio, 0, 1));
  const hastaAnio = new Date(Date.UTC(anio + 1, 0, 1));
  const movs = await MovimientoBancario.find({ userId, fecha: { $gte: desdeAnio, $lt: hastaAnio } }).select("cuentaId fecha importe saldo categoria cobroId").sort({ fecha: 1 }).lean();
  if (!movs.length) return { hayDatos: false as const, anio, mes: mes ?? null };

  // Días por cuenta con su apertura y cierre.
  type Dia = { cuenta: string; fecha: string; apertura: number; cierre: number };
  const dias: Dia[] = [];
  const grupos = new Map<string, typeof movs>();
  for (const m of movs) {
    const k = `${m.cuentaId}|${m.fecha.toISOString().slice(0, 10)}`;
    grupos.set(k, [...(grupos.get(k) ?? []), m]);
  }
  let saldosIncompletos = false;
  for (const [k, lista] of grupos) {
    const s = saldosDelDia(lista);
    if (!s) { saldosIncompletos = true; continue; }
    const [cuenta, fecha] = k.split("|");
    dias.push({ cuenta, fecha, ...s });
  }
  dias.sort((a, b) => a.fecha.localeCompare(b.fecha));

  const enRango = (f: string, d: string, h: string) => f >= d && f < h;
  const periodo = (d: string, h: string) => {
    const lista = movs.filter((m) => enRango(m.fecha.toISOString().slice(0, 10), d, h));
    const entradas = round2(lista.filter((m) => m.importe > 0).reduce((s, m) => s + m.importe, 0));
    const salidas = round2(-lista.filter((m) => m.importe < 0).reduce((s, m) => s + m.importe, 0));
    // Saldo por cuenta: apertura del primer día y cierre del último día con movimientos del período.
    const cuentas = [...new Set(dias.map((x) => x.cuenta))];
    let saldoInicial: number | null = 0;
    let saldoFinal: number | null = 0;
    for (const c of cuentas) {
      const delPeriodo = dias.filter((x) => x.cuenta === c && enRango(x.fecha, d, h));
      const antes = dias.filter((x) => x.cuenta === c && x.fecha < d);
      if (delPeriodo.length) {
        saldoInicial = saldoInicial === null ? null : round2(saldoInicial + delPeriodo[0].apertura);
        saldoFinal = saldoFinal === null ? null : round2(saldoFinal + delPeriodo[delPeriodo.length - 1].cierre);
      } else if (antes.length) {
        // Sin movimientos en el período: el saldo no cambió.
        const ultimo = antes[antes.length - 1].cierre;
        saldoInicial = saldoInicial === null ? null : round2(saldoInicial + ultimo);
        saldoFinal = saldoFinal === null ? null : round2(saldoFinal + ultimo);
      } else {
        saldoInicial = null;
        saldoFinal = null;
      }
    }
    const porTipo = (signo: 1 | -1) => {
      const t = new Map<string, number>();
      for (const m of lista) if (Math.sign(m.importe) === signo) t.set(m.categoria, (t.get(m.categoria) ?? 0) + Math.abs(m.importe));
      return [...t.entries()].map(([categoria, importe]) => ({ categoria, etiqueta: ETIQUETAS_CAJA[categoria] ?? categoria, importe: round2(importe) })).sort((a, b) => b.importe - a.importe);
    };
    return { cantidad: lista.length, entradas, salidas, neto: round2(entradas - salidas), saldoInicial, saldoFinal, entradasPorTipo: porTipo(1), salidasPorTipo: porTipo(-1) };
  };
  const iso = (dt: Date) => dt.toISOString().slice(0, 10);
  const desde = mes ? iso(new Date(Date.UTC(anio, mes - 1, 1))) : iso(desdeAnio);
  const hasta = mes ? iso(new Date(Date.UTC(anio, mes, 1))) : iso(hastaAnio);
  const total = periodo(desde, hasta);

  const primero = movs[0].fecha.toISOString().slice(0, 10);
  const ultimo = movs[movs.length - 1].fecha.toISOString().slice(0, 10);
  const porMes = Array.from({ length: 12 }, (_, i) => {
    const d = iso(new Date(Date.UTC(anio, i, 1)));
    const h = iso(new Date(Date.UTC(anio, i + 1, 1)));
    const p = periodo(d, h);
    return { mes: i + 1, entradas: p.entradas, salidas: p.salidas, saldoFinal: p.cantidad ? p.saldoFinal : null, conDatos: p.cantidad > 0 };
  });
  const ultimoMes = Number(ultimo.slice(5, 7));
  const primerMes = Number(primero.slice(5, 7));
  const mesesSinDatos = porMes.filter((m) => m.mes >= primerMes && m.mes <= ultimoMes && !m.conDatos).map((m) => m.mes);
  const cobrosSinOrden = movs.filter((m) => m.categoria === "cobro" && !m.cobroId && (!mes || m.fecha.getUTCMonth() + 1 === mes));

  return {
    hayDatos: true as const,
    anio,
    mes: mes ?? null,
    desde: primero,
    hasta: ultimo,
    ...total,
    porMes,
    mesesSinDatos,
    saldosIncompletos,
    cobrosSinOrden: { cantidad: cobrosSinOrden.length, importe: round2(cobrosSinOrden.reduce((s, m) => s + m.importe, 0)) },
    ...(await fueraDelBanco(userId, desde, hasta)),
  };
};

/** Lo cobrado que no pasa por el banco: efectivo del período y cheques que siguen en cartera. */
export const fueraDelBanco = async (userId: Types.ObjectId, desde: string, hasta: string) => {
  const [efectivo, cartera] = await Promise.all([
    Cobro.aggregate<{ _id: null; importe: number; cantidad: number }>([
      { $match: { userId, medioPago: "Efectivo", estado: "Acreditado", fechaAcreditacion: { $gte: inicioDia(desde), $lt: inicioDia(hasta) } } },
      { $group: { _id: null, importe: { $sum: "$netoCobrado" }, cantidad: { $sum: 1 } } },
    ]),
    Cobro.aggregate<{ _id: null; importe: number; cantidad: number }>([
      { $match: { userId, medioPago: "Cheque", estado: { $ne: "Cancelado" } } },
      { $unwind: "$cheques" },
      { $match: { "cheques.estado": "En cartera" } },
      { $group: { _id: null, importe: { $sum: "$cheques.importe" }, cantidad: { $sum: 1 } } },
    ]),
  ]);
  return {
    efectivoCobrado: { importe: round2(efectivo[0]?.importe ?? 0), cantidad: efectivo[0]?.cantidad ?? 0 },
    chequesEnCartera: { importe: round2(cartera[0]?.importe ?? 0), cantidad: cartera[0]?.cantidad ?? 0 },
  };
};
