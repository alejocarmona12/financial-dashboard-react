import { Types } from "mongoose";
import Cobro from "../Models/Cobro";
import MovimientoBancario from "../Models/MovimientoBancario";
import { Empresa } from "../Models/catalogos";
import { CertificadoIlegibleError, leerCertificadoRetencion, type CertificadoLeido } from "../utils/certificadoRetencion";
import { digitosCuit, round2 } from "../utils/validation";
import { cobroComoDatos, guardarCobro, type RetencionInput } from "./cobroService";

// Certificados de retención en PDF → control contra las órdenes de pago cargadas.
// Nunca cambia importes cargados: solo completa el número de certificado de una retención
// que ya coincide, o agrega una retención que falta en una OP que todavía no está cruzada
// con el banco (si ya está cruzada, agregarla cambiaría el neto: se revisa a mano).

const TOLERANCIA = 0.01;

export type EstadoCertificado = "cargado" | "completar" | "agregar" | "distinto" | "revisar" | "sinCobro" | "repetido" | "error";

export interface FilaCertificado {
  archivo: string;
  estado: EstadoCertificado;
  detalle: string;
  certificado?: Omit<CertificadoLeido, "renglones" | "sujeto"> & { regimenes: string[] };
  cobro?: { _id: string; numeroOrdenPago: string; cliente: string; fecha: Date; importeBruto: number; estado: string };
  avisos: string[];
  /** Posición de la retención dentro del cobro (para completar el número). */
  indiceRetencion?: number;
}

/** Número sin letras ni ceros a la izquierda de cada grupo: "A-0000-00142152" → "0-142152". */
const claveNumero = (s: string) => s.split(/\D+/).filter(Boolean).map((g) => String(Number(g))).join("-");
/** Último grupo numérico (el número de la OP sin el punto de venta). */
const ultimoGrupo = (s: string) => {
  const grupos = s.match(/\d+/g);
  return grupos ? String(Number(grupos[grupos.length - 1])) : "";
};
const pesos = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS" });

type CobroLean = { _id: Types.ObjectId; userId: Types.ObjectId; numeroOrdenPago: string; cliente?: string; fecha: Date; importeBruto: number; estado: string; medioPago?: string };

export const analizarCertificados = async (userIdRaw: string, archivos: Array<{ nombre: string; contenido: Buffer }>) => {
  const userId = new Types.ObjectId(userIdRaw);
  const empresa = await Empresa.findOne({ userId }).lean<{ cuit?: string }>();
  const cuitEmpresa = digitosCuit(empresa?.cuit);
  const cobros = await Cobro.find({ userId }).lean<CobroLean[]>();
  const vinculados = new Set((await MovimientoBancario.find({ userId, cobroId: { $ne: null } }).select("cobroId").lean<Array<{ cobroId?: Types.ObjectId }>>()).map((m) => String(m.cobroId)));

  // Retenciones de cada cobro, en el mismo orden con que se guardan (incluye cobros del formato anterior).
  const retencionesDe = new Map<string, RetencionInput[]>();
  const usadas = new Map<string, Set<number>>();
  const retenciones = async (c: CobroLean) => {
    const k = String(c._id);
    if (!retencionesDe.has(k)) retencionesDe.set(k, (await cobroComoDatos(c as never)).retenciones);
    if (!usadas.has(k)) usadas.set(k, new Set());
    return { lista: retencionesDe.get(k)!, usadas: usadas.get(k)! };
  };

  const vistos = new Set<string>();
  const filas: FilaCertificado[] = [];
  for (const a of archivos) {
    let cert: CertificadoLeido;
    try {
      cert = leerCertificadoRetencion(a.contenido);
    } catch (e) {
      filas.push({ archivo: a.nombre, estado: "error", detalle: e instanceof CertificadoIlegibleError ? e.message : "No se pudo leer el PDF.", avisos: [] });
      continue;
    }
    const { renglones, sujeto, ...resto } = cert;
    const fila: FilaCertificado = { archivo: a.nombre, estado: "error", detalle: "", certificado: { ...resto, regimenes: [...new Set(renglones.map((r) => r.regimen))] }, avisos: [] };
    filas.push(fila);

    if (cuitEmpresa && sujeto.cuit && sujeto.cuit !== cuitEmpresa) {
      fila.detalle = `El certificado es para el CUIT ${sujeto.cuit}, no para el de la empresa (${cuitEmpresa}).`;
      continue;
    }
    const clave = `${cert.agente.cuit}|${cert.impuesto}|${claveNumero(cert.numero)}`;
    if (vistos.has(clave)) {
      fila.estado = "repetido";
      fila.detalle = "Es el mismo certificado que otro archivo de esta tanda (se cuenta una sola vez).";
      continue;
    }
    vistos.add(clave);

    const candidatos = cobros.filter((c) => ultimoGrupo(c.numeroOrdenPago) === ultimoGrupo(cert.ordenPago));
    const exactos = candidatos.filter((c) => claveNumero(c.numeroOrdenPago) === claveNumero(cert.ordenPago));
    const elegidos = exactos.length ? exactos : candidatos;
    if (!elegidos.length) {
      fila.estado = "sinCobro";
      fila.detalle = `La orden de pago ${cert.ordenPago} no está cargada en Cobros. Cargala primero y volvé a leer el certificado.`;
      continue;
    }
    if (elegidos.length > 1) {
      fila.estado = "revisar";
      fila.detalle = `Hay ${elegidos.length} órdenes de pago con el número ${cert.ordenPago}. Revisalo a mano.`;
      continue;
    }
    const cobro = elegidos[0];
    fila.cobro = { _id: String(cobro._id), numeroOrdenPago: cobro.numeroOrdenPago, cliente: cobro.cliente ?? "", fecha: cobro.fecha, importeBruto: cobro.importeBruto, estado: cobro.estado };
    if (cert.importeOrdenPago !== null && Math.abs(cert.importeOrdenPago - cobro.importeBruto) > TOLERANCIA)
      fila.avisos.push(`El certificado dice que la OP es de ${pesos(cert.importeOrdenPago)} y en el gestor está cargada por ${pesos(cobro.importeBruto)}.`);

    const { lista, usadas: ocupadas } = await retenciones(cobro);
    const libre = (i: number) => !ocupadas.has(i) && lista[i].tipo === cert.impuesto;
    const mismoNumero = lista.findIndex((r, i) => libre(i) && r.certificado && claveNumero(String(r.certificado)) === claveNumero(cert.numero));
    const mismoImporteSinNumero = lista.findIndex((r, i) => libre(i) && !r.certificado && Math.abs(Number(r.importe) - cert.retencion) <= TOLERANCIA);
    const mismoTipoSinNumero = lista.findIndex((r, i) => libre(i) && !r.certificado);

    if (mismoNumero >= 0) {
      ocupadas.add(mismoNumero);
      const cargado = Number(lista[mismoNumero].importe);
      if (Math.abs(cargado - cert.retencion) <= TOLERANCIA) {
        fila.estado = "cargado";
        fila.detalle = "Ya está cargado en la orden de pago, con el mismo importe.";
      } else {
        fila.estado = "distinto";
        fila.detalle = `En el gestor la retención de ${cert.impuesto} figura por ${pesos(cargado)} y el certificado dice ${pesos(cert.retencion)}. Revisalo a mano.`;
      }
    } else if (mismoImporteSinNumero >= 0) {
      ocupadas.add(mismoImporteSinNumero);
      fila.estado = "completar";
      fila.indiceRetencion = mismoImporteSinNumero;
      fila.detalle = "La retención ya está cargada con el mismo importe; se le agrega el número de certificado, la fecha y la base imponible.";
    } else if (mismoTipoSinNumero >= 0) {
      ocupadas.add(mismoTipoSinNumero);
      fila.estado = "distinto";
      fila.detalle = `En el gestor la retención de ${cert.impuesto} figura por ${pesos(Number(lista[mismoTipoSinNumero].importe))} y el certificado dice ${pesos(cert.retencion)}. Revisalo a mano.`;
    } else if (vinculados.has(String(cobro._id)) || (cobro.medioPago && cobro.medioPago !== "Transferencia")) {
      fila.estado = "revisar";
      fila.detalle = `Falta esta retención en la orden de pago, pero la OP ya está ${vinculados.has(String(cobro._id)) ? "cruzada con el banco" : `cobrada con ${cobro.medioPago?.toLowerCase()}`}: agregarla cambiaría el neto cobrado. Revisá la OP a mano.`;
    } else {
      fila.estado = "agregar";
      fila.detalle = `Falta en la orden de pago: se agrega la retención de ${cert.impuesto} por ${pesos(cert.retencion)} (el neto a cobrar baja en ese importe).`;
    }
  }

  const cuenta = (e: EstadoCertificado) => filas.filter((f) => f.estado === e).length;
  const aplicables = filas.filter((f) => f.estado === "completar" || f.estado === "agregar");
  return {
    filas,
    resumen: {
      total: filas.length,
      cargados: cuenta("cargado"),
      completar: cuenta("completar"),
      agregar: cuenta("agregar"),
      aRevisar: cuenta("distinto") + cuenta("revisar") + cuenta("sinCobro"),
      repetidos: cuenta("repetido"),
      errores: cuenta("error"),
      importeAgregar: round2(filas.filter((f) => f.estado === "agregar").reduce((s, f) => s + (f.certificado?.retencion ?? 0), 0)),
    },
    aplicables: aplicables.length,
  };
};

/** Vuelve a analizar los mismos archivos y aplica solo los cambios seguros (completar y agregar). */
export const aplicarCertificados = async (userIdRaw: string, archivos: Array<{ nombre: string; contenido: Buffer }>) => {
  const analisis = await analizarCertificados(userIdRaw, archivos);
  const porCobro = new Map<string, typeof analisis.filas>();
  for (const f of analisis.filas) {
    if ((f.estado !== "completar" && f.estado !== "agregar") || !f.cobro) continue;
    porCobro.set(f.cobro._id, [...(porCobro.get(f.cobro._id) ?? []), f]);
  }
  let completadas = 0;
  let agregadas = 0;
  for (const [cobroId, filas] of porCobro) {
    const cobro = await Cobro.findOne({ _id: cobroId, userId: userIdRaw }).lean();
    if (!cobro) continue;
    const datos = await cobroComoDatos(cobro as never);
    const lista = [...datos.retenciones];
    for (const f of filas) {
      const c = f.certificado!;
      const delCertificado = { certificado: c.numero, fecha: c.fecha, ...(c.baseImponible !== null && { baseImponible: c.baseImponible }) };
      if (f.estado === "completar" && f.indiceRetencion !== undefined) {
        lista[f.indiceRetencion] = { ...lista[f.indiceRetencion], ...delCertificado };
        completadas++;
      } else if (f.estado === "agregar") {
        lista.push({ tipo: c.impuesto, importe: c.retencion, ...delCertificado });
        agregadas++;
      }
    }
    // El mismo guardado que la pantalla de Cobros: recalcula totales, neto y estado de las facturas.
    await guardarCobro(userIdRaw, { ...datos, retenciones: lista }, cobroId);
  }
  return { completadas, agregadas, ordenesActualizadas: porCobro.size, resumen: analisis.resumen };
};
