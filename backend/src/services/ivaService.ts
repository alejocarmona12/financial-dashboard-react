import { Types } from "mongoose";
import Compra from "../Models/Compra";
import ComprobanteEmitido from "../Models/ComprobanteEmitido";
import Factura from "../Models/Factura";
import Retencion from "../Models/Retencion";
import { retencionesIibbBancoPorMes } from "./resumenBancoService";
import ConfiguracionImpuestos from "../Models/ConfiguracionImpuestos";
import { round2 } from "../utils/validation";

// Posición mensual de IVA (mecánica del F.2002, simplificada) e información de IIBB y SUSS.
// Débito: comprobantes emitidos según ARCA; si un mes no tiene emitidos importados se usan las
// facturas del sistema y el mes queda "provisorio". Crédito: IVA de compras A y M.
// Las notas de crédito restan. Todo se agrupa por mes de la fecha del comprobante (UTC).

export interface MesIva {
  periodo: string; // "AAAA-MM"
  fuenteDebito: "arca" | "facturas" | "sin datos";
  comprobantesVenta: number;
  ventasNetoGravado: number;
  debitoFiscal: number;
  comprobantesCompra: number;
  creditoFiscal: number;
  saldoTecnicoAnterior: number;
  impuestoDeterminado: number;
  saldoTecnicoSiguiente: number;
  retencionesIva: number;
  percepcionesIva: number;
  saldoLibreAnterior: number;
  aPagar: number;
  saldoLibreSiguiente: number;
  percepcionesSinClasificar: number;
  // IIBB y SUSS (informativo)
  iibbBase: number;
  iibbImpuesto: number | null;
  retencionesIibb: number;
  /** Parte de las retenciones de IIBB que hizo el banco. */
  retencionesIibbBanco: number;
  percepcionesIibb: number;
  retencionesSuss: number;
  retencionesGanancias: number;
}

export type Suma = Map<string, Record<string, number>>;

export const signo = (campo: string) => ({ $cond: ["$notaCredito", { $multiply: [`$${campo}`, -1] }, `$${campo}`] });
export const mes = { $dateToString: { format: "%Y-%m", date: "$fecha" } };

export const agrupar = async (cursor: Promise<Array<{ _id: string } & Record<string, number>>>): Promise<Suma> =>
  new Map((await cursor).map(({ _id, ...resto }) => [_id, resto]));

const siguiente = (p: string) => {
  const [a, m] = p.split("-").map(Number);
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
};

export interface VentaMes {
  fuente: "arca" | "facturas";
  cantidad: number;
  neto: number; // neto gravado
  noGravadoExento: number;
  iva: number;
}

/**
 * Ventas por mes (con signo: las notas de crédito restan). Si el mes tiene comprobantes
 * emitidos de ARCA se usan esos; si no, las facturas del sistema (provisorio).
 * Se usa para IVA, IIBB y Ganancias: un solo criterio para todo.
 */
export const ventasMensuales = async (uid: Types.ObjectId, hasta: Date, desde?: Date): Promise<Map<string, VentaMes>> => {
  const rango = { $lt: hasta, ...(desde ? { $gte: desde } : {}) };
  const [emitidos, facturas] = await Promise.all([
    agrupar(ComprobanteEmitido.aggregate([
      { $match: { userId: uid, fecha: rango } },
      { $group: { _id: mes, cantidad: { $sum: 1 }, neto: { $sum: signo("netoGravado") }, ng: { $sum: signo("noGravado") }, ex: { $sum: signo("exento") }, iva: { $sum: signo("totalIva") } } },
    ])),
    agrupar(Factura.aggregate([
      { $match: { userId: uid, fecha: rango, estado: { $ne: "Cancelada" } } },
      { $group: { _id: mes, cantidad: { $sum: 1 }, neto: { $sum: "$neto" }, iva: { $sum: "$iva" } } },
    ])),
  ]);
  const resultado = new Map<string, VentaMes>();
  for (const p of new Set([...emitidos.keys(), ...facturas.keys()])) {
    const e = emitidos.get(p);
    const f = facturas.get(p);
    resultado.set(p, e
      ? { fuente: "arca", cantidad: e.cantidad, neto: round2(e.neto), noGravadoExento: round2((e.ng ?? 0) + (e.ex ?? 0)), iva: round2(e.iva) }
      : { fuente: "facturas", cantidad: f!.cantidad, neto: round2(f!.neto), noGravadoExento: 0, iva: round2(f!.iva) });
  }
  return resultado;
};

export const obtenerConfiguracion = async (userId: string) =>
  (await ConfiguracionImpuestos.findOne({ userId }).lean()) ?? {
    ivaPeriodoInicio: "", ivaSaldoTecnicoInicial: 0, ivaSaldoLibreInicial: 0, iibbAlicuota: undefined, observaciones: "",
  };

/** Posición de IVA mes a mes del año pedido, con los saldos arrastrados desde el período de inicio. */
export const posicionIva = async (userId: string, anio: number) => {
  const uid = new Types.ObjectId(userId);
  const config = await obtenerConfiguracion(userId);
  const hasta = new Date(Date.UTC(anio + 1, 0, 1));

  const [ventas, compras, retenciones, retIibbBanco] = await Promise.all([
    ventasMensuales(uid, hasta),
    agrupar(Compra.aggregate([
      { $match: { userId: uid, fecha: { $lt: hasta } } },
      {
        $group: {
          _id: mes,
          cantidad: { $sum: 1 },
          credito: { $sum: { $cond: [{ $in: ["$letra", ["A", "M"]] }, signo("totalIva"), 0] } },
          percIva: { $sum: signo("percepcionIva") },
          percIibb: { $sum: signo("percepcionIibb") },
          otros: { $sum: signo("otrosTributos") },
        },
      },
    ])),
    agrupar(Retencion.aggregate([
      { $match: { userId: uid, fecha: { $lt: hasta } } },
      {
        $group: {
          _id: mes,
          iva: { $sum: { $cond: [{ $eq: ["$tipo", "IVA"] }, "$importe", 0] } },
          iibb: { $sum: { $cond: [{ $eq: ["$tipo", "IIBB"] }, "$importe", 0] } },
          suss: { $sum: { $cond: [{ $eq: ["$tipo", "SUSS"] }, "$importe", 0] } },
          ganancias: { $sum: { $cond: [{ $eq: ["$tipo", "Ganancias"] }, "$importe", 0] } },
        },
      },
    ])),
    retencionesIibbBancoPorMes(uid, hasta),
  ]);

  // Primer período del cálculo: el de inicio cargado o, si no hay, el primer mes con datos.
  const conDatos = [...ventas.keys(), ...compras.keys(), ...retenciones.keys()].sort();
  const inicio = /^\d{4}-\d{2}$/.test(config.ivaPeriodoInicio ?? "") ? config.ivaPeriodoInicio! : conDatos[0] ?? `${anio}-01`;
  const primerMesAnio = `${anio}-01`;
  const desde = inicio < primerMesAnio ? inicio : primerMesAnio;
  const ultimo = `${anio}-12`;

  let saldoTecnico = config.ivaSaldoTecnicoInicial ?? 0;
  let saldoLibre = config.ivaSaldoLibreInicial ?? 0;
  const alicuotaIibb = typeof config.iibbAlicuota === "number" ? config.iibbAlicuota : null;
  const meses: MesIva[] = [];
  const avisos = new Set<string>();

  for (let p = desde; p <= ultimo; p = siguiente(p)) {
    const enCalculo = p >= inicio;
    const v = ventas.get(p);
    const c = compras.get(p);
    const r = retenciones.get(p);
    const fuente: MesIva["fuenteDebito"] = v?.fuente ?? "sin datos";
    const venta = v ?? { cantidad: 0, neto: 0, iva: 0 };
    const debito = round2(venta.iva);
    const credito = round2(c?.credito ?? 0);
    const retIva = round2(r?.iva ?? 0);
    const percIva = round2(c?.percIva ?? 0);

    const saldoTecnicoAnterior = enCalculo ? round2(saldoTecnico) : 0;
    const saldoLibreAnterior = enCalculo ? round2(saldoLibre) : 0;
    let determinado = round2(debito - credito - saldoTecnicoAnterior);
    let tecnicoSiguiente = 0;
    if (determinado < 0) {
      tecnicoSiguiente = -determinado;
      determinado = 0;
    }
    let aPagar = round2(determinado - retIva - percIva - saldoLibreAnterior);
    let libreSiguiente = 0;
    if (aPagar < 0) {
      libreSiguiente = -aPagar;
      aPagar = 0;
    }
    if (enCalculo) {
      saldoTecnico = tecnicoSiguiente;
      saldoLibre = libreSiguiente;
    }
    const sinClasificar = round2((c?.otros ?? 0) - (c?.percIva ?? 0) - (c?.percIibb ?? 0));
    if (p >= primerMesAnio) {
      if (fuente === "facturas") avisos.add("Hay meses sin los comprobantes emitidos de ARCA: el débito se tomó de las facturas del sistema (provisorio).");
      if (sinClasificar > 0.009) avisos.add("Hay percepciones sin clasificar como IVA o IIBB: no se descontaron. Clasificalas en Compras.");
      const iibbBase = round2(venta.neto);
      meses.push({
        periodo: p,
        fuenteDebito: fuente,
        comprobantesVenta: venta.cantidad,
        ventasNetoGravado: iibbBase,
        debitoFiscal: debito,
        comprobantesCompra: c?.cantidad ?? 0,
        creditoFiscal: credito,
        saldoTecnicoAnterior,
        impuestoDeterminado: determinado,
        saldoTecnicoSiguiente: round2(tecnicoSiguiente),
        retencionesIva: retIva,
        percepcionesIva: percIva,
        saldoLibreAnterior,
        aPagar,
        saldoLibreSiguiente: round2(libreSiguiente),
        percepcionesSinClasificar: sinClasificar,
        iibbBase,
        iibbImpuesto: alicuotaIibb === null ? null : round2((iibbBase * alicuotaIibb) / 100),
        // IIBB: retenciones de clientes (certificados) + las del banco (SIRCREB).
        retencionesIibb: round2((r?.iibb ?? 0) + (retIibbBanco.get(p) ?? 0)),
        retencionesIibbBanco: retIibbBanco.get(p) ?? 0,
        percepcionesIibb: round2(c?.percIibb ?? 0),
        retencionesSuss: round2(r?.suss ?? 0),
        retencionesGanancias: round2(r?.ganancias ?? 0),
      });
    }
  }

  if (!config.ivaPeriodoInicio) avisos.add("No hay saldos iniciales cargados: el cálculo arranca en 0 desde el primer mes con datos. Pedile al contador los saldos a favor de la última declaración presentada.");
  if (inicio > primerMesAnio) avisos.add(`El arrastre de saldos empieza en ${inicio}: los meses anteriores se muestran sin saldos anteriores.`);

  const suma = (k: keyof MesIva) => round2(meses.reduce((s, m) => s + (Number(m[k]) || 0), 0));
  return {
    anio,
    periodoInicio: inicio,
    configuracion: config,
    avisos: [...avisos],
    meses,
    totales: {
      debitoFiscal: suma("debitoFiscal"),
      creditoFiscal: suma("creditoFiscal"),
      retencionesIva: suma("retencionesIva"),
      percepcionesIva: suma("percepcionesIva"),
      aPagar: suma("aPagar"),
      iibbBase: suma("iibbBase"),
      iibbImpuesto: alicuotaIibb === null ? null : suma("iibbImpuesto"),
      retencionesIibb: suma("retencionesIibb"),
      retencionesIibbBanco: suma("retencionesIibbBanco"),
      percepcionesIibb: suma("percepcionesIibb"),
      retencionesSuss: suma("retencionesSuss"),
      retencionesGanancias: suma("retencionesGanancias"),
    },
  };
};
