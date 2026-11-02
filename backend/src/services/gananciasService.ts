import { Types } from "mongoose";
import BienDeUso from "../Models/BienDeUso";
import Compra from "../Models/Compra";
import Cobro from "../Models/Cobro";
import GananciasPeriodo from "../Models/GananciasPeriodo";
import Retencion from "../Models/Retencion";
import { Maquina } from "../Models/catalogos";
import { DatosInvalidosError, fecha, importe, round2, texto, textoOpcional } from "../utils/validation";
import { signo, ventasMensuales } from "./ivaService";
import { impuestoChequeDelAnio } from "./resumenBancoService";

// Gasto de compras: en A y M, neto + no gravado + exento + otros conceptos no detallados (el IVA
// computable y las percepciones no son gasto); en B, C y otros, el total sin percepciones.
// Estimación de Ganancias de una persona humana con actividad empresaria (tercera categoría).
// Ventas netas − gastos de las compras − amortizaciones − otros gastos = ganancia neta.
// − deducciones personales y generales = ganancia neta sujeta a impuesto → escala del art. 94.
// − retenciones, anticipos y otros pagos a cuenta = saldo estimado.
// Es una estimación para planificar: la declaración la presenta el contador.

type Datos = Record<string, unknown>;

/** Gasto de una compra (con signo): en A y M lo que no es IVA computable ni percepciones;
 *  en B, C y otros, el total sin percepciones (el IVA es costo). Expresión de agregación. */
export const GASTO_COMPRA = {
  $cond: [
    { $in: ["$letra", ["A", "M"]] },
    { $add: [signo("netoGravado"), signo("noGravado"), signo("exento"), { $cond: ["$notaCredito", { $multiply: [{ $ifNull: ["$otrosConceptos", 0] }, -1] }, { $ifNull: ["$otrosConceptos", 0] }] }] },
    { $subtract: [signo("total"), signo("otrosTributos")] },
  ],
};
export interface Tramo { desde: number; hasta?: number; fijo: number; porcentaje: number }
export interface Concepto { concepto: string; importe: number }

const vacio = (v: unknown) => v === undefined || v === null || v === "";
const porcentaje = (v: unknown) => {
  const n = importe(v, "Porcentaje del impuesto al cheque", { mayorACero: false });
  if (n > 100) throw new DatosInvalidosError("Porcentaje del impuesto al cheque: tiene que estar entre 0 y 100.");
  return n;
};

const conceptos = (lista: unknown, campo: string): Concepto[] => {
  if (vacio(lista)) return [];
  if (!Array.isArray(lista)) throw new DatosInvalidosError(`${campo}: formato inválido.`);
  return lista
    .filter((c) => c && !(vacio((c as Datos).concepto) && vacio((c as Datos).importe)))
    .map((c, i) => ({
      concepto: texto((c as Datos).concepto, `${campo} (fila ${i + 1}): concepto`, { max: 120 }),
      importe: importe((c as Datos).importe, `${campo} (fila ${i + 1}): importe`, { mayorACero: false }),
    }));
};

/** Escala del art. 94: tramos consecutivos desde 0; solo el último puede no tener tope. */
const validarEscala = (lista: unknown): Tramo[] => {
  if (vacio(lista)) return [];
  if (!Array.isArray(lista)) throw new DatosInvalidosError("Escala: formato inválido.");
  const tramos = lista
    .filter((t) => t && !["desde", "hasta", "fijo", "porcentaje"].every((k) => vacio((t as Datos)[k])))
    .map((t, i) => {
      const d = t as Datos;
      const tramo: Tramo = {
        desde: importe(d.desde, `Escala, tramo ${i + 1}: desde`, { mayorACero: false }),
        fijo: importe(d.fijo ?? 0, `Escala, tramo ${i + 1}: monto fijo`, { mayorACero: false }),
        porcentaje: importe(d.porcentaje, `Escala, tramo ${i + 1}: porcentaje`, { mayorACero: false }),
      };
      if (!vacio(d.hasta)) tramo.hasta = importe(d.hasta, `Escala, tramo ${i + 1}: hasta`);
      if (tramo.porcentaje > 100) throw new DatosInvalidosError(`Escala, tramo ${i + 1}: el porcentaje no puede superar 100.`);
      return tramo;
    })
    .sort((a, b) => a.desde - b.desde);
  tramos.forEach((t, i) => {
    if (i === 0 && t.desde !== 0) throw new DatosInvalidosError("Escala: el primer tramo tiene que empezar en 0.");
    if (t.hasta !== undefined && t.hasta <= t.desde) throw new DatosInvalidosError(`Escala, tramo ${i + 1}: "hasta" tiene que ser mayor que "desde".`);
    const siguiente = tramos[i + 1];
    if (siguiente) {
      if (t.hasta === undefined) throw new DatosInvalidosError(`Escala, tramo ${i + 1}: solo el último tramo puede quedar sin tope.`);
      if (Math.abs(siguiente.desde - t.hasta) > 1) throw new DatosInvalidosError(`Escala: el tramo ${i + 2} tiene que empezar donde termina el ${i + 1} (${t.hasta}).`);
    }
  });
  return tramos;
};

export const validarPeriodo = (body: Datos) => ({
  escala: validarEscala(body.escala),
  gananciaNoImponible: vacio(body.gananciaNoImponible) ? 0 : importe(body.gananciaNoImponible, "Ganancia no imponible", { mayorACero: false }),
  deduccionEspecial: vacio(body.deduccionEspecial) ? 0 : importe(body.deduccionEspecial, "Deducción especial", { mayorACero: false }),
  cargasFamilia: conceptos(body.cargasFamilia, "Cargas de familia"),
  deduccionesGenerales: conceptos(body.deduccionesGenerales, "Deducciones generales"),
  otrosGastos: conceptos(body.otrosGastos, "Otros gastos deducibles"),
  anticipos: conceptos(body.anticipos, "Anticipos"),
  otrosPagosACuenta: conceptos(body.otrosPagosACuenta, "Otros pagos a cuenta"),
  porcentajeImpuestoCheque: vacio(body.porcentajeImpuestoCheque) ? 33 : porcentaje(body.porcentajeImpuestoCheque),
  observaciones: textoOpcional(body.observaciones, "Las observaciones"),
});

export const validarBien = async (body: Datos, userId: string) => {
  const vida = Number(body.vidaUtilAnios);
  if (!Number.isInteger(vida) || vida < 1 || vida > 50) throw new DatosInvalidosError("Vida útil: ingresá los años (entero entre 1 y 50).");
  const alta = fecha(body.fechaAlta, "La fecha de alta");
  const baja = vacio(body.fechaBaja) ? undefined : fecha(body.fechaBaja, "La fecha de baja");
  if (baja && baja < alta) throw new DatosInvalidosError("La fecha de baja no puede ser anterior a la de alta.");
  const id = (v: unknown, campo: string) => {
    if (vacio(v)) return undefined;
    if (!Types.ObjectId.isValid(String(v))) throw new DatosInvalidosError(`${campo}: el valor no es válido.`);
    return new Types.ObjectId(String(v));
  };
  const maquinaId = id(body.maquinaId, "Máquina");
  if (maquinaId && !(await Maquina.exists({ _id: maquinaId, userId }))) throw new DatosInvalidosError("La máquina no existe.");
  const compraId = id(body.compraId, "Compra");
  if (compraId && !(await Compra.exists({ _id: compraId, userId }))) throw new DatosInvalidosError("La compra no existe.");
  return {
    descripcion: texto(body.descripcion, "Descripción", { max: 150 }),
    maquinaId,
    compraId,
    fechaAlta: alta,
    valorOrigen: importe(body.valorOrigen, "Valor de origen"),
    vidaUtilAnios: vida,
    fechaBaja: baja,
    observaciones: textoOpcional(body.observaciones, "Las observaciones"),
  };
};

/** Impuesto según la escala: monto fijo del tramo + porcentaje sobre el excedente del "desde". */
export const impuestoSegunEscala = (base: number, escala: Tramo[]) => {
  if (base <= 0 || !escala.length) return 0;
  const tramo = escala.find((t) => base > t.desde && (t.hasta === undefined || base <= t.hasta)) ?? escala[escala.length - 1];
  return round2(tramo.fijo + ((base - tramo.desde) * tramo.porcentaje) / 100);
};

const anioDe = (d: Date) => d.getUTCFullYear();

/** Cuota de amortización del año y valor residual al cierre. */
export const amortizacionDelAnio = (b: { fechaAlta: Date; fechaBaja?: Date | null; valorOrigen: number; vidaUtilAnios: number }, anio: number) => {
  const alta = anioDe(new Date(b.fechaAlta));
  const baja = b.fechaBaja ? anioDe(new Date(b.fechaBaja)) : null;
  const cuotaAnual = b.valorOrigen / b.vidaUtilAnios;
  const amortizable = (a: number) => a >= alta && a < alta + b.vidaUtilAnios && (baja === null || a < baja);
  let acumulada = 0;
  for (let a = alta; a <= anio; a++) if (amortizable(a)) acumulada += cuotaAnual;
  return {
    cuota: amortizable(anio) ? round2(cuotaAnual) : 0,
    acumulada: round2(Math.min(acumulada, b.valorOrigen)),
    residual: round2(Math.max(0, b.valorOrigen - acumulada)),
  };
};

const sumar = (lista: Concepto[] = []) => round2(lista.reduce((s, c) => s + (c.importe || 0), 0));

export const calcularGanancias = async (userId: string, anio: number) => {
  const uid = new Types.ObjectId(userId);
  const desde = new Date(Date.UTC(anio, 0, 1));
  const hasta = new Date(Date.UTC(anio + 1, 0, 1));
  const [periodo, ventas, comprasPorDestino, bienes, comprasBienUso, retenciones, cheque, financiera] = await Promise.all([
    GananciasPeriodo.findOne({ userId: uid, anio }).lean(),
    ventasMensuales(uid, hasta, desde),
    Compra.aggregate<{ _id: string; cantidad: number; gasto: number }>([
      { $match: { userId: uid, fecha: { $gte: desde, $lt: hasta }, destino: { $ne: "Bien de uso" } } },
      {
        $group: {
          _id: "$destino",
          cantidad: { $sum: 1 },
          // A y M: lo que no es IVA computable ni percepciones. B, C y otros: el total sin percepciones (el IVA es costo).
          gasto: {
            $sum: GASTO_COMPRA,
          },
        },
      },
    ]),
    BienDeUso.find({ userId: uid }).sort({ fechaAlta: 1 }).lean(),
    Compra.find({ userId: uid, destino: "Bien de uso" }).select("fecha proveedorNombre tipo puntoVenta numero netoGravado noGravado exento total letra descripcion maquinaId").sort({ fecha: -1 }).lean(),
    Retencion.aggregate<{ _id: null; total: number; cantidad: number }>([
      { $match: { userId: uid, tipo: "Ganancias", fecha: { $gte: desde, $lt: hasta } } },
      { $group: { _id: null, total: { $sum: "$importe" }, cantidad: { $sum: 1 } } },
    ]),
    impuestoChequeDelAnio(uid, anio),
    // Cheques cambiados en financiera: lo que se dejó (cheque − recibido) es gasto financiero.
    Cobro.aggregate<{ _id: null; costo: number; cantidad: number }>([
      { $match: { userId: uid, medioPago: "Cheque" } },
      { $unwind: "$cheques" },
      { $match: { "cheques.estado": "Cambiado en financiera", "cheques.fechaEstado": { $gte: desde, $lt: hasta } } },
      { $group: { _id: null, costo: { $sum: { $subtract: ["$cheques.importe", { $ifNull: ["$cheques.importeRecibido", "$cheques.importe"] }] } }, cantidad: { $sum: 1 } } },
    ]),
  ]);

  const avisos: string[] = [];
  const mesesVenta = [...ventas.entries()].sort(([a], [b]) => a.localeCompare(b));
  const provisorios = mesesVenta.filter(([, v]) => v.fuente === "facturas").map(([p]) => p);
  if (provisorios.length) avisos.push(`En ${provisorios.length} ${provisorios.length === 1 ? "mes" : "meses"} las ventas salen de las facturas del sistema (faltan los emitidos de ARCA).`);
  const ventasNetas = round2(mesesVenta.reduce((s, [, v]) => s + v.neto + v.noGravadoExento, 0));

  const gastosCompras = comprasPorDestino.map((g) => ({ destino: g._id, cantidad: g.cantidad, importe: round2(g.gasto) })).sort((a, b) => b.importe - a.importe);
  const totalCompras = round2(gastosCompras.reduce((s, g) => s + g.importe, 0));

  const amortizaciones = bienes.map((b) => ({ _id: String(b._id), descripcion: b.descripcion, maquinaId: b.maquinaId ? String(b.maquinaId) : undefined, compraId: b.compraId ? String(b.compraId) : undefined, fechaAlta: b.fechaAlta, fechaBaja: b.fechaBaja ?? null, valorOrigen: b.valorOrigen, vidaUtilAnios: b.vidaUtilAnios, observaciones: b.observaciones, ...amortizacionDelAnio(b, anio) }));
  const totalAmortizacion = round2(amortizaciones.reduce((s, a) => s + a.cuota, 0));
  const vinculadas = new Set(bienes.filter((b) => b.compraId).map((b) => String(b.compraId)));
  const sugerencias = comprasBienUso.filter((c) => !vinculadas.has(String(c._id))).map((c) => ({
    compraId: String(c._id), fecha: c.fecha, proveedor: c.proveedorNombre, comprobante: `${c.tipo} ${String(c.puntoVenta).padStart(5, "0")}-${String(c.numero).padStart(8, "0")}`,
    descripcion: c.descripcion, maquinaId: c.maquinaId ? String(c.maquinaId) : undefined,
    valorSugerido: round2(["A", "M"].includes(c.letra) ? c.netoGravado + c.noGravado + c.exento + ((c as { otrosConceptos?: number }).otrosConceptos ?? 0) : c.total),
  }));
  if (sugerencias.length) avisos.push(`Hay ${sugerencias.length} ${sugerencias.length === 1 ? "compra marcada" : "compras marcadas"} como bien de uso sin cargar en la lista de amortizaciones: no se están descontando.`);

  const otrosGastos = sumar(periodo?.otrosGastos as Concepto[]);
  // Impuesto al cheque, desde los resúmenes del banco importados.
  const porcentajeCheque = periodo?.porcentajeImpuestoCheque ?? 33;
  const chequePagoACuenta = round2((cheque.total * porcentajeCheque) / 100);
  const impuestoCheque = { ...cheque, porcentaje: porcentajeCheque, pagoACuenta: chequePagoACuenta, gasto: round2(cheque.total - chequePagoACuenta) };
  if (!cheque.cantidad) avisos.push("No hay resúmenes del banco importados para este año: el impuesto al cheque no se está computando (Banco → Importar resumen).");
  const descuentoCheques = { importe: round2(financiera[0]?.costo ?? 0), cantidad: financiera[0]?.cantidad ?? 0 };
  const gananciaNeta = round2(ventasNetas - totalCompras - totalAmortizacion - otrosGastos - impuestoCheque.gasto - descuentoCheques.importe);

  const cargas = sumar(periodo?.cargasFamilia as Concepto[]);
  const generales = sumar(periodo?.deduccionesGenerales as Concepto[]);
  const gni = periodo?.gananciaNoImponible ?? 0;
  const especial = periodo?.deduccionEspecial ?? 0;
  const deducciones = round2(gni + especial + cargas + generales);
  const baseImponible = round2(Math.max(0, gananciaNeta - deducciones));
  const escala = (periodo?.escala ?? []) as Tramo[];
  const impuesto = escala.length ? impuestoSegunEscala(baseImponible, escala) : null;

  const totalRetenciones = round2(retenciones[0]?.total ?? 0);
  const totalAnticipos = sumar(periodo?.anticipos as Concepto[]);
  const otrosPagos = sumar(periodo?.otrosPagosACuenta as Concepto[]);
  const pagosACuenta = round2(totalRetenciones + totalAnticipos + otrosPagos + impuestoCheque.pagoACuenta);
  const saldo = impuesto === null ? null : round2(impuesto - pagosACuenta);

  if (!periodo) avisos.push(`Falta cargar los datos de Ganancias ${anio} (escala del art. 94 y deducciones). Los da el contador; cambian cada año.`);
  else {
    if (!escala.length) avisos.push("Falta la escala del art. 94: no se puede calcular el impuesto.");
    if (!gni) avisos.push("La ganancia no imponible está en 0: revisá con el contador.");
  }

  // Proyección lineal del año en curso (solo ventas y compras; lo demás se toma como está cargado).
  const hoy = new Date();
  let proyeccion: null | { meses: number; ventasNetas: number; gastosCompras: number; gananciaNeta: number; baseImponible: number; impuesto: number | null } = null;
  if (anio === hoy.getUTCFullYear()) {
    const ultimoMes = Math.max(0, ...mesesVenta.map(([p]) => Number(p.slice(5, 7))));
    if (ultimoMes > 0 && ultimoMes < 12) {
      const factor = 12 / ultimoMes;
      const pv = round2(ventasNetas * factor);
      const pc = round2(totalCompras * factor);
      const pg = round2(pv - pc - totalAmortizacion - otrosGastos - impuestoCheque.gasto - descuentoCheques.importe);
      const pb = round2(Math.max(0, pg - deducciones));
      proyeccion = { meses: ultimoMes, ventasNetas: pv, gastosCompras: pc, gananciaNeta: pg, baseImponible: pb, impuesto: escala.length ? impuestoSegunEscala(pb, escala) : null };
    }
  }

  return {
    anio,
    periodo,
    avisos,
    ventas: { total: ventasNetas, meses: mesesVenta.map(([p, v]) => ({ periodo: p, fuente: v.fuente, importe: round2(v.neto + v.noGravadoExento) })) },
    gastosCompras: { total: totalCompras, porDestino: gastosCompras },
    amortizaciones: { total: totalAmortizacion, bienes: amortizaciones },
    sugerenciasBienes: sugerencias,
    otrosGastos,
    impuestoCheque,
    descuentoCheques,
    gananciaNeta,
    deducciones: { gananciaNoImponible: gni, deduccionEspecial: especial, cargasFamilia: cargas, generales, total: deducciones },
    baseImponible,
    impuesto,
    alicuotaEfectiva: impuesto !== null && gananciaNeta > 0 ? round2((impuesto / gananciaNeta) * 100) : null,
    pagosACuenta: { retenciones: totalRetenciones, cantidadRetenciones: retenciones[0]?.cantidad ?? 0, anticipos: totalAnticipos, impuestoCheque: impuestoCheque.pagoACuenta, otros: otrosPagos, total: pagosACuenta },
    saldo,
    // Referencia: el contador calcula los anticipos del año siguiente (desde 2026 con ajuste por IPC).
    baseAnticiposReferencia: impuesto === null ? null : round2(Math.max(0, impuesto - totalRetenciones - otrosPagos - impuestoCheque.pagoACuenta)),
    proyeccion,
  };
};
