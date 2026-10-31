import { Types } from "mongoose";
import Compra from "../Models/Compra";
import ComprobanteEmitido from "../Models/ComprobanteEmitido";
import Factura from "../Models/Factura";
import Proveedor from "../Models/Proveedor";
import { Empresa } from "../Models/catalogos";
import type { Celda, Hojas } from "../utils/xlsx";
import { DatosInvalidosError, digitosCuit, round2 } from "../utils/validation";
import { claveDe } from "../controllers/configuracionController";
import {
  TOLERANCIA_CIERRE, alicuotasVacias, discriminaIva, formatoCuit, sumaIva, sumaNetos, tipoPorCodigo, type Alicuotas,
} from "./compraService";

// Importación de "Mis Comprobantes" de ARCA (Recibidos = compras, Emitidos = ventas).
// Reglas: los importes se toman tal cual figuran en ARCA (no se calcula ningún impuesto),
// no se repite un comprobante que ya está y no se modifica nada existente.

export type TipoArchivoArca = "recibidos" | "emitidos";

export interface FilaArca {
  fila: number;
  estado: "nuevo" | "existe" | "error";
  motivo?: string;
  fecha: string;
  tipoCodigo: number;
  tipo: string;
  letra: string;
  notaCredito: boolean;
  puntoVenta: number;
  numero: number;
  cae: string;
  cuit: string;
  nombre: string;
  alicuotas: Alicuotas;
  netoGravado: number;
  noGravado: number;
  exento: number;
  totalIva: number;
  otrosTributos: number;
  otrosConceptos: number;
  total: number;
  /** Emitidos: factura del sistema con el mismo número (se vincula, no se duplica). */
  facturaId?: string;
  facturaNumero?: string;
  advertencia?: string;
}

export interface PlanArca {
  tipoArchivo: TipoArchivoArca;
  cuitArchivo: string;
  advertencias: string[];
  filas: FilaArca[];
  /** Años de los comprobantes del archivo (para pasar a ese año después de importar). */
  anios: number[];
  desde: string;
  hasta: string;
  resumen: {
    total: number;
    nuevos: number;
    existentes: number;
    errores: number;
    proveedoresNuevos: number;
    vinculadas: number;
    netoNuevo: number;
    ivaNuevo: number;
    creditoFiscalNuevo: number;
    otrosTributosNuevo: number;
    totalNuevo: number;
  };
}

// Encabezados de ARCA → campo. Se buscan por nombre, no por posición.
const COLUMNAS = {
  fecha: "fecha",
  tipo: "tipo",
  pv: "punto de venta",
  numero: "numero desde",
  cae: "cod. autorizacion",
  neto0: "neto grav. iva 0%",
  iva25: "iva 2,5%",
  neto25: "neto grav. iva 2,5%",
  iva5: "iva 5%",
  neto5: "neto grav. iva 5%",
  iva105: "iva 10,5%",
  neto105: "neto grav. iva 10,5%",
  iva21: "iva 21%",
  neto21: "neto grav. iva 21%",
  iva27: "iva 27%",
  neto27: "neto grav. iva 27%",
  netoGravado: "neto gravado total",
  noGravado: "neto no gravado",
  exento: "op. exentas",
  otros: "otros tributos",
  totalIva: "total iva",
  total: "imp. total",
  moneda: "moneda",
  tipoCambio: "tipo cambio",
} as const;

const numeroArca = (v: Celda): number => {
  if (v === null || v === "") return 0;
  if (typeof v === "number") return v;
  let t = String(v).replace(/[$\s]/g, "");
  if (t.includes(",") && t.includes(".")) t = t.replace(/\./g, "").replace(",", ".");
  else if (t.includes(",")) t = t.replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};

/** ARCA exporta la fecha como "dd/mm/aaaa" (texto) o como número de serie de Excel. */
const fechaArca = (v: Celda): string => {
  if (typeof v === "number") return new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10);
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(v ?? "").trim());
  if (!m) return "";
  return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
};

/** "1 - Factura A" → código 1. */
const tipoArca = (v: Celda) => {
  const t = String(v ?? "").trim();
  const m = /^(\d+)\s*-\s*(.+)$/.exec(t);
  const codigo = m ? Number(m[1]) : NaN;
  const conocido = Number.isFinite(codigo) ? tipoPorCodigo(codigo) : undefined;
  if (conocido) return conocido;
  const nombre = m ? m[2].trim() : t;
  const letra = /\s([ABCM])$/.exec(nombre)?.[1] ?? "";
  return { codigo, nombre, letra, notaCredito: /cr[eé]dito/i.test(nombre) };
};

/** Número de factura del sistema: "387", "3-387" o "0003-00000387" → { pv?, numero }. */
const numeroFactura = (texto: string) => {
  const partes = texto.match(/\d+/g) ?? [];
  if (!partes.length) return null;
  return { pv: partes.length > 1 ? Number(partes[0]) : undefined, numero: Number(partes[partes.length - 1]) };
};

/**
 * Al registrar una factura en el sistema, la vincula con su comprobante emitido de ARCA
 * (mismo número y punto de venta, si se informó). Solo si hay uno y todavía no está vinculado.
 */
export const vincularFacturaConEmitido = async (userId: Types.ObjectId, factura: { _id: Types.ObjectId; numero: string }) => {
  if (await ComprobanteEmitido.exists({ userId, facturaId: factura._id })) return;
  const n = numeroFactura(factura.numero);
  if (!n) return;
  const candidatos = await ComprobanteEmitido.find({ userId, numero: n.numero, notaCredito: false, ...(n.pv !== undefined ? { puntoVenta: n.pv } : {}) }).select("_id facturaId").lean<Array<{ _id: Types.ObjectId; facturaId?: Types.ObjectId }>>();
  if (candidatos.length !== 1 || candidatos[0].facturaId) return;
  await ComprobanteEmitido.updateOne({ _id: candidatos[0]._id, userId }, { $set: { facturaId: factura._id } });
};

export const analizarArca = async (hojas: Hojas, userId: string): Promise<PlanArca> => {
  const filas = Object.values(hojas)[0] ?? [];
  const titulo = String(filas[0]?.find((c) => c !== null) ?? "");
  const tituloClave = claveDe(titulo);
  const tipoArchivo: TipoArchivoArca | null = tituloClave.includes("comprobantes recibidos") ? "recibidos" : tituloClave.includes("comprobantes emitidos") ? "emitidos" : null;
  if (!tipoArchivo)
    throw new DatosInvalidosError('El archivo no parece un "Mis Comprobantes" de ARCA. Descargalo desde ARCA → Mis Comprobantes → Recibidos o Emitidos → Exportar a Excel.');

  const cuitArchivo = digitosCuit(/cuit\s*(\d{11})/i.exec(titulo)?.[1] ?? "");
  const advertencias: string[] = [];
  const empresa = await Empresa.findOne({ userId }).select("cuit").lean<{ cuit?: string }>();
  const cuitEmpresa = digitosCuit(empresa?.cuit);
  if (cuitEmpresa && cuitArchivo && cuitEmpresa !== cuitArchivo)
    throw new DatosInvalidosError(`El archivo es del CUIT ${formatoCuit(cuitArchivo)}, pero la empresa tiene cargado el CUIT ${formatoCuit(cuitEmpresa)}. No se importó nada.`);
  if (!cuitEmpresa) advertencias.push("La empresa no tiene CUIT cargado en Configuración: no se pudo verificar que el archivo sea de la empresa.");

  const iEnc = filas.findIndex((f) => f.some((c) => claveDe(c) === "fecha") && f.some((c) => claveDe(c) === "tipo"));
  if (iEnc < 0) throw new DatosInvalidosError("No se encontró la fila de encabezados (Fecha, Tipo, Punto de Venta…).");
  const cols = new Map<string, number>();
  filas[iEnc].forEach((c, j) => c !== null && cols.set(claveDe(c), j));
  const col = (nombre: string) => cols.get(nombre) ?? -1;
  const quien = tipoArchivo === "recibidos" ? "emisor" : "receptor";
  const cCuit = col(`nro. doc. ${quien}`);
  const cNombre = col(`denominacion ${quien}`);
  const faltan: string[] = [COLUMNAS.fecha, COLUMNAS.tipo, COLUMNAS.pv, COLUMNAS.numero, COLUMNAS.total].filter((n) => col(n) < 0);
  if (cNombre < 0) faltan.push(`denominación ${quien}`);
  if (faltan.length) throw new DatosInvalidosError(`Faltan columnas en el archivo: ${faltan.join(", ")}.`);

  const valor = (f: Celda[], nombre: string) => (col(nombre) >= 0 ? f[col(nombre)] ?? null : null);
  const plan: FilaArca[] = [];

  for (let i = iEnc + 1; i < filas.length; i++) {
    const f = filas[i] ?? [];
    if (!f.some((c) => c !== null && c !== "")) continue;
    const tipo = tipoArca(valor(f, COLUMNAS.tipo));
    const alicuotas = alicuotasVacias();
    for (const k of Object.keys(alicuotas) as Array<keyof Alicuotas>) alicuotas[k] = round2(numeroArca(valor(f, COLUMNAS[k])));
    const fila: FilaArca = {
      fila: i + 1,
      estado: "nuevo",
      fecha: fechaArca(valor(f, COLUMNAS.fecha)),
      tipoCodigo: tipo.codigo,
      tipo: tipo.nombre,
      letra: tipo.letra,
      notaCredito: tipo.notaCredito,
      puntoVenta: numeroArca(valor(f, COLUMNAS.pv)),
      numero: numeroArca(valor(f, COLUMNAS.numero)),
      cae: String(valor(f, COLUMNAS.cae) ?? "").trim(),
      cuit: cCuit >= 0 ? formatoCuit(f[cCuit]) : "",
      nombre: String(f[cNombre] ?? "").replace(/\s+/g, " ").trim(),
      alicuotas,
      netoGravado: round2(numeroArca(valor(f, COLUMNAS.netoGravado))),
      noGravado: round2(numeroArca(valor(f, COLUMNAS.noGravado))),
      exento: round2(numeroArca(valor(f, COLUMNAS.exento))),
      totalIva: round2(numeroArca(valor(f, COLUMNAS.totalIva))),
      otrosTributos: round2(numeroArca(valor(f, COLUMNAS.otros))),
      otrosConceptos: 0,
      total: round2(numeroArca(valor(f, COLUMNAS.total))),
    };
    const moneda = String(valor(f, COLUMNAS.moneda) ?? "$").trim();
    const errores: string[] = [];
    if (!fila.fecha) errores.push("fecha inválida");
    if (!Number.isFinite(fila.tipoCodigo)) errores.push("tipo de comprobante desconocido");
    if (!Number.isInteger(fila.puntoVenta) || !Number.isInteger(fila.numero) || fila.numero <= 0) errores.push("punto de venta o número inválido");
    if (!fila.nombre) errores.push("sin denominación");
    if (moneda && moneda !== "$" && moneda.toUpperCase() !== "PES") errores.push(`moneda ${moneda}: solo se importan comprobantes en pesos`);
    const numericos = [fila.netoGravado, fila.noGravado, fila.exento, fila.totalIva, fila.otrosTributos, fila.total, ...Object.values(alicuotas)];
    if (numericos.some((n) => !Number.isFinite(n))) errores.push("importes ilegibles");
    if (!errores.length && discriminaIva(fila.letra)) {
      // ARCA es la fuente oficial: si el emisor redondeó mal, se importa igual tal cual y se avisa.
      const avisos: string[] = [];
      if (Math.abs(sumaNetos(alicuotas) - fila.netoGravado) > TOLERANCIA_CIERRE || Math.abs(sumaIva(alicuotas) - fila.totalIva) > TOLERANCIA_CIERRE)
        avisos.push("el detalle por alícuota no coincide con los totales");
      const suma = round2(fila.netoGravado + fila.noGravado + fila.exento + fila.totalIva + fila.otrosTributos);
      const diferencia = round2(fila.total - suma);
      if (diferencia > TOLERANCIA_CIERRE) {
        // El total trae un concepto que ARCA no detalla (típico: impuestos al combustible en tiques de estaciones).
        fila.otrosConceptos = diferencia;
        avisos.push(`el total incluye ${diferencia.toFixed(2)} que ARCA no detalla (en combustible suelen ser los impuestos al combustible): se guarda como «otros conceptos», sin crédito fiscal y como gasto`);
      } else if (diferencia < -TOLERANCIA_CIERRE) {
        avisos.push(`los importes suman ${suma.toFixed(2)} y el total es ${fila.total.toFixed(2)} (diferencia del emisor; se toma como figura en ARCA)`);
      }
      if (avisos.length) fila.advertencia = avisos.join("; ");
    }
    if (errores.length) {
      fila.estado = "error";
      fila.motivo = errores.join("; ");
    }
    plan.push(fila);
  }
  if (!plan.length) throw new DatosInvalidosError("El archivo no tiene comprobantes.");

  // Repetidos dentro del mismo archivo.
  const clave = (f: { cuit?: string; tipoCodigo: number; puntoVenta: number; numero: number }) =>
    `${tipoArchivo === "recibidos" ? digitosCuit(f.cuit) : ""}|${f.tipoCodigo}|${f.puntoVenta}|${f.numero}`;
  const vistos = new Set<string>();
  for (const f of plan) {
    if (f.estado === "error") continue;
    if (vistos.has(clave(f))) Object.assign(f, { estado: "error", motivo: "repetido en el archivo" });
    vistos.add(clave(f));
  }

  // Ya cargados.
  const uid = new Types.ObjectId(userId);
  if (tipoArchivo === "recibidos") {
    const ya = await Compra.find({ userId: uid }).select("proveedorCuit tipoCodigo puntoVenta numero").lean<Array<{ proveedorCuit: string; tipoCodigo: number; puntoVenta: number; numero: number }>>();
    const existentes = new Set(ya.map((c) => clave({ cuit: c.proveedorCuit, tipoCodigo: c.tipoCodigo, puntoVenta: c.puntoVenta, numero: c.numero })));
    for (const f of plan) if (f.estado === "nuevo" && existentes.has(clave(f))) Object.assign(f, { estado: "existe", motivo: "ya está cargado" });
  } else {
    const ya = await ComprobanteEmitido.find({ userId: uid }).select("tipoCodigo puntoVenta numero").lean<Array<{ tipoCodigo: number; puntoVenta: number; numero: number }>>();
    const existentes = new Set(ya.map((c) => clave(c)));
    for (const f of plan) if (f.estado === "nuevo" && existentes.has(clave(f))) Object.assign(f, { estado: "existe", motivo: "ya está cargado" });
    // Vincular con las facturas del sistema por número (solo facturas, no notas de crédito).
    const facturas = await Factura.find({ userId: uid }).select("numero total").lean<Array<{ _id: Types.ObjectId; numero: string; total: number }>>();
    const porNumero = new Map<number, Array<{ id: string; numero: string; total: number; pv?: number }>>();
    for (const fac of facturas) {
      const n = numeroFactura(fac.numero);
      if (!n) continue;
      porNumero.set(n.numero, [...(porNumero.get(n.numero) ?? []), { id: String(fac._id), numero: fac.numero, total: fac.total, pv: n.pv }]);
    }
    for (const f of plan) {
      if (f.estado !== "nuevo" || f.notaCredito) continue;
      const candidatas = (porNumero.get(f.numero) ?? []).filter((c) => c.pv === undefined || c.pv === f.puntoVenta);
      if (candidatas.length !== 1) continue;
      const fac = candidatas[0];
      f.facturaId = fac.id;
      f.facturaNumero = fac.numero;
      if (Math.abs(fac.total - f.total) > TOLERANCIA_CIERRE)
        f.advertencia = `En el sistema la factura ${fac.numero} tiene total ${fac.total.toFixed(2)} y en ARCA ${f.total.toFixed(2)}. Revisala.`;
    }
  }

  const nuevos = plan.filter((f) => f.estado === "nuevo");
  let proveedoresNuevos = 0;
  if (tipoArchivo === "recibidos") {
    const conocidos = new Set((await Proveedor.find({ userId: uid }).select("cuit razonSocial").lean<Array<{ cuit: string; razonSocial: string }>>()).map((p) => p.cuit ? digitosCuit(p.cuit) : `n:${claveDe(p.razonSocial)}`));
    const nuevosProv = new Set(nuevos.map((f) => digitosCuit(f.cuit) || `n:${claveDe(f.nombre)}`).filter((k) => !conocidos.has(k)));
    proveedoresNuevos = nuevosProv.size;
  }
  const signo = (f: FilaArca) => (f.notaCredito ? -1 : 1);
  const sumar = (fn: (f: FilaArca) => number) => round2(nuevos.reduce((s, f) => s + signo(f) * fn(f), 0));
  const fechas = plan.map((f) => f.fecha).filter(Boolean).sort();
  return {
    tipoArchivo,
    anios: [...new Set(fechas.map((f) => Number(f.slice(0, 4))))],
    desde: fechas[0] ?? "",
    hasta: fechas[fechas.length - 1] ?? "",
    cuitArchivo: formatoCuit(cuitArchivo),
    advertencias,
    filas: plan,
    resumen: {
      total: plan.length,
      nuevos: nuevos.length,
      existentes: plan.filter((f) => f.estado === "existe").length,
      errores: plan.filter((f) => f.estado === "error").length,
      proveedoresNuevos,
      vinculadas: nuevos.filter((f) => f.facturaId).length,
      netoNuevo: sumar((f) => f.netoGravado),
      ivaNuevo: sumar((f) => f.totalIva),
      creditoFiscalNuevo: sumar((f) => (discriminaIva(f.letra) ? f.totalIva : 0)),
      otrosTributosNuevo: sumar((f) => f.otrosTributos),
      totalNuevo: sumar((f) => f.total),
    },
  };
};

const datosComunes = (f: FilaArca, userId: Types.ObjectId) => ({
  userId,
  fecha: new Date(`${f.fecha}T12:00:00.000Z`),
  tipoCodigo: f.tipoCodigo,
  tipo: f.tipo,
  letra: f.letra,
  notaCredito: f.notaCredito,
  puntoVenta: f.puntoVenta,
  numero: f.numero,
  cae: f.cae,
  alicuotas: f.alicuotas,
  netoGravado: f.netoGravado,
  noGravado: f.noGravado,
  exento: f.exento,
  totalIva: f.totalIva,
  otrosTributos: f.otrosTributos,
  otrosConceptos: f.otrosConceptos,
  total: f.total,
});

/** Crea lo nuevo del plan (el plan se recalcula en el servidor justo antes). */
export const ejecutarArca = async (plan: PlanArca, userId: string) => {
  const uid = new Types.ObjectId(userId);
  const nuevos = plan.filas.filter((f) => f.estado === "nuevo");
  if (!nuevos.length) return { creados: 0, proveedoresCreados: 0 };

  if (plan.tipoArchivo === "emitidos") {
    const docs = nuevos.map((f) => ({ ...datosComunes(f, uid), clienteCuit: f.cuit, clienteNombre: f.nombre, ...(f.facturaId ? { facturaId: new Types.ObjectId(f.facturaId) } : {}) }));
    const creados = await ComprobanteEmitido.insertMany(docs, { ordered: true });
    return { creados: creados.length, proveedoresCreados: 0 };
  }

  // Proveedores: uno por CUIT; el nombre se toma del primer comprobante.
  const existentes = await Proveedor.find({ userId: uid }).select("cuit razonSocial").lean<Array<{ _id: Types.ObjectId; cuit: string; razonSocial: string }>>();
  const claveProv = (cuit: string, nombre: string) => digitosCuit(cuit) || `n:${claveDe(nombre)}`;
  const idPorClave = new Map(existentes.map((p) => [claveProv(p.cuit, p.razonSocial), p._id]));
  const aCrear = new Map<string, { userId: Types.ObjectId; cuit: string; razonSocial: string }>();
  for (const f of nuevos) {
    const k = claveProv(f.cuit, f.nombre);
    if (!idPorClave.has(k) && !aCrear.has(k)) aCrear.set(k, { userId: uid, cuit: digitosCuit(f.cuit).length === 11 ? f.cuit : "", razonSocial: f.nombre });
  }
  const proveedores = aCrear.size ? await Proveedor.insertMany([...aCrear.values()], { ordered: true }) : [];
  [...aCrear.keys()].forEach((k, i) => idPorClave.set(k, proveedores[i]._id));

  const docs = nuevos.map((f) => ({
    ...datosComunes(f, uid),
    proveedorId: idPorClave.get(claveProv(f.cuit, f.nombre)),
    proveedorCuit: digitosCuit(f.cuit).length === 11 ? f.cuit : "",
    proveedorNombre: f.nombre,
    origen: "arca" as const,
  }));
  const creados = await Compra.insertMany(docs, { ordered: true });
  return { creados: creados.length, proveedoresCreados: proveedores.length };
};

/** Cuándo se importó por última vez de ARCA y hasta qué fecha llegan los comprobantes. */
export const DIAS_AVISO_IMPORTACION = 30;
export const estadoImportacionArca = async (userId: string) => {
  const uid = new Types.ObjectId(userId);
  const [compra, emitido] = await Promise.all([
    Compra.findOne({ userId: uid, origen: "arca" }).sort({ createdAt: -1 }).select("createdAt").lean<{ createdAt?: Date }>(),
    ComprobanteEmitido.findOne({ userId: uid }).sort({ createdAt: -1 }).select("createdAt").lean<{ createdAt?: Date }>(),
  ]);
  const [ultimaCompra, ultimaVenta] = await Promise.all([
    Compra.findOne({ userId: uid, origen: "arca" }).sort({ fecha: -1 }).select("fecha").lean<{ fecha?: Date }>(),
    ComprobanteEmitido.findOne({ userId: uid }).sort({ fecha: -1 }).select("fecha").lean<{ fecha?: Date }>(),
  ]);
  const fechas = [compra?.createdAt, emitido?.createdAt].filter(Boolean).map((d) => new Date(d as Date).getTime());
  const ultimaImportacion = fechas.length ? new Date(Math.max(...fechas)) : null;
  const dias = ultimaImportacion ? Math.floor((Date.now() - ultimaImportacion.getTime()) / 86400000) : null;
  return {
    ultimaImportacion,
    diasDesdeImportacion: dias,
    comprasHasta: ultimaCompra?.fecha ?? null,
    ventasHasta: ultimaVenta?.fecha ?? null,
    vencida: dias === null || dias > DIAS_AVISO_IMPORTACION,
    diasAviso: DIAS_AVISO_IMPORTACION,
  };
};
