import { Types } from "mongoose";
import Cobro, { ESTADOS_CHEQUE, MEDIOS_PAGO, TIPOS_CHEQUE } from "../Models/Cobro";
import Factura from "../Models/Factura";
import Orden from "../Models/Orden";
import Retencion, { TIPOS_RETENCION } from "../Models/Retencion";
import MovimientoBancario from "../Models/MovimientoBancario";
import { Cliente, CuentaBancaria, Empresa, PLAZO_COBRO_PREDETERMINADO, TipoRetencion } from "../Models/catalogos";
import { deleteSourceMovement, syncCobroMovement } from "./financialMovementService";
import { vincularMovimientos } from "./resumenBancoService";
import { DatosInvalidosError, enlaceOpcional, fecha, importe, opcion, round2, texto, textoOpcional } from "../utils/validation";

// ======================================================================
// COBROS (órdenes de pago). Único lugar con la lógica de:
//  - cuánto se cobró de cada factura (bruto aplicado por cobros acreditados),
//  - estado de facturas y órdenes según lo cobrado,
//  - totales de la OP (retenciones, descuentos y transferencia).
// ======================================================================

type Id = Types.ObjectId;
type Datos = Record<string, unknown>;
const TOLERANCIA = 0.01;

/** Aplicaciones de un cobro. Los cobros del formato anterior valen como una sola aplicación por el bruto. */
export const aplicacionesDe = (cobro: { aplicaciones?: Array<{ facturaId: Id; ordenId?: Id | null; importe: number }>; facturaId?: Id | null; ordenId?: Id | null; importeBruto: number }) =>
  cobro.aplicaciones?.length
    ? cobro.aplicaciones.map((a) => ({ facturaId: a.facturaId, ordenId: a.ordenId ?? undefined, importe: a.importe }))
    : cobro.facturaId
      ? [{ facturaId: cobro.facturaId, ordenId: cobro.ordenId ?? undefined, importe: cobro.importeBruto }]
      : [];

/** Filtro de cobros que tocan una factura o una orden (formato nuevo y anterior). */
export const filtroCobrosDeFactura = (facturaId: Id) => ({ $or: [{ facturaId }, { "aplicaciones.facturaId": facturaId }] });
export const filtroCobrosDeOrden = (ordenId: Id) => ({ $or: [{ ordenId }, { "aplicaciones.ordenId": ordenId }] });

/**
 * Etapa de agregación ($lookup) que agrega a cada factura lo cobrado:
 * bruto aplicado, neto y descuentos proporcionales, y cantidad de cobros acreditados.
 * Resultado en el campo `pagos` (array de 0 o 1 elemento).
 */
export const lookupPagosDeFactura = (campoId = "$_id") => ({
  $lookup: {
    from: "cobros",
    let: { facturaId: campoId },
    pipeline: [
      {
        $match: {
          $expr: {
            $and: [
              { $eq: ["$estado", "Acreditado"] },
              { $or: [{ $eq: ["$facturaId", "$$facturaId"] }, { $in: ["$$facturaId", { $ifNull: ["$aplicaciones.facturaId", []] }] }] },
            ],
          },
        },
      },
      {
        $set: {
          aplicado: {
            $cond: [
              { $gt: [{ $size: { $ifNull: ["$aplicaciones", []] } }, 0] },
              { $sum: { $map: { input: { $filter: { input: "$aplicaciones", as: "ap", cond: { $eq: ["$$ap.facturaId", "$$facturaId"] } } }, as: "ap", in: "$$ap.importe" } } },
              "$importeBruto",
            ],
          },
        },
      },
      { $set: { proporcion: { $cond: [{ $gt: ["$importeBruto", 0] }, { $divide: ["$aplicado", "$importeBruto"] }, 0] } } },
      {
        $group: {
          _id: null,
          bruto: { $sum: "$aplicado" },
          neto: { $sum: { $multiply: ["$netoCobrado", "$proporcion"] } },
          descuentos: { $sum: { $multiply: ["$totalDescuentos", "$proporcion"] } },
          cantidad: { $sum: 1 },
        },
      },
    ],
    as: "pagos",
  },
});

/** Condición de $lookup: cobros que pertenecen a la orden `$$ordenId` (formato nuevo y anterior). */
export const exprCobroDeOrden = { $or: [{ $eq: ["$ordenId", "$$ordenId"] }, { $in: ["$$ordenId", { $ifNull: ["$aplicaciones.ordenId", []] }] }] };

/** Bruto acreditado aplicado a cada factura (opcionalmente sin contar un cobro). */
const cobradoPorFactura = async (facturaIds: Id[], userId: Id, excluirCobroId?: Id) => {
  const cobros = await Cobro.find({
    userId,
    estado: "Acreditado",
    ...(excluirCobroId ? { _id: { $ne: excluirCobroId } } : {}),
    $or: [{ facturaId: { $in: facturaIds } }, { "aplicaciones.facturaId": { $in: facturaIds } }],
  }).lean();
  const mapa = new Map<string, { cobrado: number; ultima?: Date }>();
  for (const c of cobros) {
    for (const a of aplicacionesDe(c)) {
      const k = String(a.facturaId);
      const fila = mapa.get(k) ?? { cobrado: 0 };
      fila.cobrado += a.importe;
      if (c.fechaAcreditacion && (!fila.ultima || c.fechaAcreditacion > fila.ultima)) fila.ultima = c.fechaAcreditacion;
      mapa.set(k, fila);
    }
  }
  return mapa;
};

/** Saldo pendiente de cada factura, contando también cobros pendientes de acreditación (para no cobrar dos veces). */
const comprometidoPorFactura = async (facturaIds: Id[], userId: Id, excluirCobroId?: Id) => {
  const cobros = await Cobro.find({
    userId,
    estado: { $ne: "Cancelado" },
    ...(excluirCobroId ? { _id: { $ne: excluirCobroId } } : {}),
    $or: [{ facturaId: { $in: facturaIds } }, { "aplicaciones.facturaId": { $in: facturaIds } }],
  }).lean();
  const mapa = new Map<string, number>();
  for (const c of cobros) for (const a of aplicacionesDe(c)) mapa.set(String(a.facturaId), (mapa.get(String(a.facturaId)) ?? 0) + a.importe);
  return mapa;
};

/** Recalcula el estado de las facturas y de sus órdenes según lo cobrado. */
export const recalcularFacturas = async (facturaIds: Id[], userId: Id) => {
  if (!facturaIds.length) return;
  const facturas = await Factura.find({ _id: { $in: facturaIds }, userId });
  const cobrado = await cobradoPorFactura(facturas.map((f) => f._id), userId);
  const ordenes = new Set<string>();
  for (const f of facturas) {
    if (f.ordenId) ordenes.add(String(f.ordenId));
    if (f.estado === "Cancelada") continue;
    const c = cobrado.get(String(f._id))?.cobrado ?? 0;
    const estado = c >= f.total - TOLERANCIA ? "Pagada" : c > TOLERANCIA ? "Parcial" : "Pendiente";
    if (f.estado !== estado) await Factura.updateOne({ _id: f._id }, { $set: { estado } });
  }
  for (const id of ordenes) await recalcularEstadoOrden(new Types.ObjectId(id), userId);
};

/**
 * Estado de la orden según sus facturas:
 *  - sin facturas: no se toca (puede venir del circuito anterior, con PDF de factura);
 *  - todas pagadas y lo facturado cubre el total de la OC: Cobrada;
 *  - si no: Facturada.
 * Una orden Cobrada por este circuito no genera ingreso propio: el ingreso son las transferencias.
 */
export const recalcularEstadoOrden = async (ordenId: Id, userId: Id) => {
  const orden = await Orden.findOne({ _id: ordenId, userId });
  if (!orden || orden.estado === "Cancelada") return;
  const facturas = await Factura.find({ ordenId, userId, estado: { $ne: "Cancelada" } }).lean();
  // Sin facturas no se cambia nada: la orden puede venir del circuito anterior
  // (factura en PDF o marcada como cobrada a mano, con su propio ingreso).
  if (!facturas.length) return;
  const facturado = facturas.reduce((s, f) => s + f.total, 0);
  const todasPagadas = facturas.every((f) => f.estado === "Pagada");
  const cubreOc = facturado >= orden.total - 1;
  const fechaFactura = facturas.reduce((min, f) => (f.fecha < min ? f.fecha : min), facturas[0].fecha);
  if (todasPagadas && cubreOc) {
    const cobrado = await cobradoPorFactura(facturas.map((f) => f._id), userId);
    const ultima = [...cobrado.values()].map((v) => v.ultima).filter(Boolean).sort((a, b) => b!.getTime() - a!.getTime())[0];
    await Orden.updateOne({ _id: ordenId }, { $set: { estado: "Cobrada", fechaCobro: ultima ?? new Date(), fechaFactura } });
    await deleteSourceMovement("orden", ordenId, userId);
  } else {
    await Orden.updateOne({ _id: ordenId }, { $set: { estado: "Facturada", fechaFactura }, $unset: { fechaCobro: 1 } });
    await deleteSourceMovement("orden", ordenId, userId);
  }
};

export interface RetencionInput {
  tipo: string;
  importe: unknown;
  certificado?: unknown;
  fecha?: unknown;
  facturaId?: unknown;
  tipoRetencionId?: unknown;
  baseImponible?: unknown;
}

const idOpcional = (value: unknown, campo: string) => {
  if (value === undefined || value === null || value === "") return undefined;
  if (!Types.ObjectId.isValid(String(value))) throw new DatosInvalidosError(`${campo}: el valor no es válido.`);
  return new Types.ObjectId(String(value));
};

const CAMPO_POR_TIPO: Record<(typeof TIPOS_RETENCION)[number], "iibb" | "ganancias" | "ivaRetenido" | "suss" | "otrasRetenciones"> = {
  IIBB: "iibb", Ganancias: "ganancias", IVA: "ivaRetenido", SUSS: "suss", Otros: "otrasRetenciones",
};

/**
 * Valida y guarda una orden de pago completa (alta o edición).
 * datos: numeroOrdenPago, fecha, estado, fechaAcreditacion, cuentaId, clienteId/cliente,
 *        importeBruto, aplicaciones[{facturaId, importe}], retenciones[RetencionInput], otrosDescuentos, observaciones.
 */
/** Cheques del cobro. Los que ya existían conservan su _id (y con él su historial). */
const validarCheques = (valor: unknown) => {
  const lista = Array.isArray(valor) ? (valor as Datos[]) : [];
  return lista.map((c, i) => {
    const n = `Cheque ${i + 1}`;
    const estado = opcion(c.estado ?? "En cartera", ESTADOS_CHEQUE, `${n}: estado`);
    const importeCheque = importe(c.importe, `${n}: importe`);
    const importeRecibido = c.importeRecibido === undefined || c.importeRecibido === null || c.importeRecibido === "" ? undefined : importe(c.importeRecibido, `${n}: importe recibido`, { mayorACero: false });
    if (importeRecibido !== undefined && importeRecibido > importeCheque + TOLERANCIA) throw new DatosInvalidosError(`${n}: lo recibido no puede ser mayor que el cheque.`);
    return {
      ...(c._id && Types.ObjectId.isValid(String(c._id)) ? { _id: new Types.ObjectId(String(c._id)) } : {}),
      tipo: opcion(c.tipo ?? "E-cheq", TIPOS_CHEQUE, `${n}: tipo`),
      numero: textoOpcional(c.numero, `${n}: número`, { max: 40 }),
      banco: textoOpcional(c.banco, `${n}: banco`, { max: 80 }),
      librador: textoOpcional(c.librador, `${n}: librador`, { max: 120 }),
      fechaPago: fecha(c.fechaPago, `${n}: fecha de pago`),
      importe: importeCheque,
      estado,
      fechaEstado: c.fechaEstado ? fecha(c.fechaEstado, `${n}: fecha`) : undefined,
      destino: textoOpcional(c.destino, `${n}: destino`, { max: 120 }),
      importeRecibido,
      observaciones: textoOpcional(c.observaciones, `${n}: observaciones`),
    };
  });
};

/** Cambia el estado de un cheque (endosar, cambiar en financiera, depositar, rechazar o volver a cartera). */
export const actualizarCheque = async (userIdRaw: string, cobroId: string, chequeId: string, datos: Datos) => {
  const userId = new Types.ObjectId(userIdRaw);
  const cobro = await Cobro.findOne({ _id: cobroId, userId });
  if (!cobro) throw new DatosInvalidosError("No se encontró el cobro.");
  const cheque = (cobro.cheques as unknown as Array<Datos & { _id: Id; importe: number }>).find((c) => String(c._id) === chequeId);
  if (!cheque) throw new DatosInvalidosError("No se encontró el cheque.");
  const estado = opcion(datos.estado, ESTADOS_CHEQUE, "El estado");
  const fechaEstado = estado === "En cartera" ? undefined : fecha(datos.fechaEstado, "La fecha");
  const destino = textoOpcional(datos.destino, "El destino", { max: 120 });
  if (estado === "Endosado" && !destino) throw new DatosInvalidosError("Indicá a quién se endosó el cheque.");
  let importeRecibido: number | undefined;
  if (estado === "Cambiado en financiera") {
    importeRecibido = importe(datos.importeRecibido, "Importe recibido");
    if (importeRecibido > cheque.importe + TOLERANCIA) throw new DatosInvalidosError("Lo recibido no puede ser mayor que el cheque.");
  }
  Object.assign(cheque, { estado, fechaEstado, destino: estado === "Endosado" || estado === "Cambiado en financiera" ? destino : "", importeRecibido, observaciones: textoOpcional(datos.observaciones, "Las observaciones") ?? cheque.observaciones });
  cobro.markModified("cheques");
  await cobro.save();
  return cobro;
};

export const guardarCobro = async (userIdRaw: string, datos: Datos, cobroId?: string) => {
  const userId = new Types.ObjectId(userIdRaw);
  const existente = cobroId ? await Cobro.findOne({ _id: cobroId, userId }) : null;
  if (cobroId && !existente) throw new DatosInvalidosError("No se encontró el cobro.");

  const numeroOrdenPago = texto(datos.numeroOrdenPago, "El número de orden de pago", { max: 60 });
  const fechaPago = fecha(datos.fecha, "La fecha de pago");
  const estado = opcion(datos.estado ?? "Pendiente", ["Pendiente", "Acreditado", "Cancelado"] as const, "El estado");
  const fechaAcreditacion = datos.fechaAcreditacion ? fecha(datos.fechaAcreditacion, "La fecha de acreditación") : undefined;
  if (estado === "Acreditado" && !fechaAcreditacion) throw new DatosInvalidosError("La fecha de acreditación es obligatoria para un cobro acreditado.");
  const importeBruto = importe(datos.importeBruto, "Importe bruto");
  const otrosDescuentos = datos.otrosDescuentos === undefined || datos.otrosDescuentos === "" ? 0 : importe(datos.otrosDescuentos, "Otros descuentos", { mayorACero: false });

  const medioPago = opcion(datos.medioPago ?? "Transferencia", MEDIOS_PAGO, "El medio de pago");

  // Cuenta bancaria (opcional) del catálogo. Solo para transferencias.
  const cuentaId = medioPago === "Transferencia" ? idOpcional(datos.cuentaId, "La cuenta bancaria") : undefined;
  let banco = medioPago === "Transferencia" ? textoOpcional(datos.banco, "El banco", { max: 120 }) : "";
  if (cuentaId) {
    const cuenta = await CuentaBancaria.findOne({ _id: cuentaId, userId }).lean<{ banco: string; numero: string }>();
    if (!cuenta) throw new DatosInvalidosError("La cuenta bancaria no existe.");
    banco = `${cuenta.banco} ${cuenta.numero}`;
  }

  // Aplicaciones a facturas.
  const aplicacionesRaw = Array.isArray(datos.aplicaciones) ? (datos.aplicaciones as Datos[]) : [];
  if (!aplicacionesRaw.length) throw new DatosInvalidosError("Indicá al menos una factura que paga esta orden de pago.");
  const facturaIds = aplicacionesRaw.map((a) => idOpcional(a.facturaId, "La factura"));
  if (facturaIds.some((id) => !id)) throw new DatosInvalidosError("Cada aplicación tiene que indicar la factura.");
  if (new Set(facturaIds.map(String)).size !== facturaIds.length) throw new DatosInvalidosError("Una factura está repetida en la orden de pago.");
  const facturas = await Factura.find({ _id: { $in: facturaIds }, userId }).lean();
  const facturaPorId = new Map(facturas.map((f) => [String(f._id), f]));
  const comprometido = await comprometidoPorFactura(facturaIds as Id[], userId, existente?._id);
  const aplicaciones = aplicacionesRaw.map((a, i) => {
    const f = facturaPorId.get(String(facturaIds[i]));
    if (!f) throw new DatosInvalidosError("Alguna factura no existe.");
    if (f.estado === "Cancelada") throw new DatosInvalidosError(`La factura ${f.numero} está cancelada.`);
    const monto = importe(a.importe, `Importe aplicado a ${f.numero}`);
    const saldo = round2(f.total - (comprometido.get(String(f._id)) ?? 0));
    if (monto > saldo + TOLERANCIA) throw new DatosInvalidosError(`A la factura ${f.numero} le quedan ${saldo.toLocaleString("es-AR", { style: "currency", currency: "ARS" })} por cobrar; no se le puede aplicar más.`);
    return { facturaId: f._id, ordenId: f.ordenId ?? undefined, importe: monto };
  });
  const aplicado = round2(aplicaciones.reduce((s, a) => s + a.importe, 0));
  if (Math.abs(aplicado - importeBruto) > TOLERANCIA)
    throw new DatosInvalidosError(`Lo aplicado a facturas (${aplicado.toLocaleString("es-AR", { style: "currency", currency: "ARS" })}) tiene que ser igual al bruto de la orden de pago.`);

  // Cliente: el indicado o el de las facturas.
  const clienteId = idOpcional(datos.clienteId, "El cliente");
  let cliente = textoOpcional(datos.cliente, "El cliente", { max: 150 });
  if (clienteId) {
    const c = await Cliente.findOne({ _id: clienteId, userId }).lean<{ nombre: string }>();
    if (!c) throw new DatosInvalidosError("El cliente no existe.");
    cliente = c.nombre;
  }
  if (!cliente) cliente = [...new Set(facturas.map((f) => f.cliente))].join(" / ");

  // Retenciones (una por certificado).
  const retencionesRaw = Array.isArray(datos.retenciones) ? (datos.retenciones as RetencionInput[]) : [];
  const tiposCatalogo = await TipoRetencion.find({ userId }).lean<Array<{ _id: Id; impuesto: string }>>();
  const retenciones = retencionesRaw.map((r) => {
    const tipoRetencionId = idOpcional(r.tipoRetencionId, "El tipo de retención");
    const delCatalogo = tipoRetencionId ? tiposCatalogo.find((t) => String(t._id) === String(tipoRetencionId)) : undefined;
    if (tipoRetencionId && !delCatalogo) throw new DatosInvalidosError("El tipo de retención no existe.");
    const tipo = opcion(delCatalogo ? delCatalogo.impuesto : r.tipo, TIPOS_RETENCION, "El impuesto de la retención");
    const facturaId = idOpcional(r.facturaId, "La factura de la retención");
    if (facturaId && !aplicaciones.some((a) => String(a.facturaId) === String(facturaId))) throw new DatosInvalidosError("Una retención indica una factura que no está en esta orden de pago.");
    return {
      tipo,
      tipoRetencionId,
      importe: importe(r.importe, `Retención ${tipo}`),
      baseImponible: r.baseImponible === undefined || r.baseImponible === null || r.baseImponible === "" ? undefined : importe(r.baseImponible, "Base imponible", { mayorACero: false }),
      certificado: textoOpcional(r.certificado, "El certificado", { max: 60 }),
      fecha: r.fecha ? fecha(r.fecha, "La fecha de la retención") : fechaPago,
      facturaId,
      ordenId: facturaId ? aplicaciones.find((a) => String(a.facturaId) === String(facturaId))?.ordenId : undefined,
    };
  });
  const porTipo = { iibb: 0, ganancias: 0, ivaRetenido: 0, suss: 0, otrasRetenciones: 0 };
  for (const r of retenciones) porTipo[CAMPO_POR_TIPO[r.tipo]] += r.importe;
  (Object.keys(porTipo) as Array<keyof typeof porTipo>).forEach((k) => (porTipo[k] = round2(porTipo[k])));
  const totalDescuentos = round2(Object.values(porTipo).reduce((s, v) => s + v, 0) + otrosDescuentos);
  const netoCobrado = round2(importeBruto - totalDescuentos);
  if (netoCobrado < 0) throw new DatosInvalidosError("Las retenciones y descuentos superan el bruto de la orden de pago.");

  // Cheques: la suma tiene que dar el neto. Se conserva el estado de cada uno (endosado, depositado…).
  const cheques = medioPago === "Cheque" ? validarCheques(datos.cheques) : [];
  if (medioPago === "Cheque") {
    if (!cheques.length) throw new DatosInvalidosError("Cargá al menos un cheque.");
    const sumaCheques = round2(cheques.reduce((s, c) => s + c.importe, 0));
    if (Math.abs(sumaCheques - netoCobrado) > TOLERANCIA)
      throw new DatosInvalidosError(`Los cheques suman ${sumaCheques.toLocaleString("es-AR", { style: "currency", currency: "ARS" })} y el neto a cobrar es ${netoCobrado.toLocaleString("es-AR", { style: "currency", currency: "ARS" })}. Revisá los importes.`);
  }

  // Si se informó la transferencia real, tiene que coincidir (control = 0, como en la planilla).
  if (datos.transferencia !== undefined && datos.transferencia !== null && datos.transferencia !== "") {
    const informada = importe(datos.transferencia, "Transferencia", { mayorACero: false });
    if (Math.abs(informada - netoCobrado) > TOLERANCIA)
      throw new DatosInvalidosError(`La transferencia informada no coincide: bruto − descuentos = ${netoCobrado.toLocaleString("es-AR", { style: "currency", currency: "ARS" })}. Revisá los importes.`);
  }

  const campos = {
    numeroOrdenPago, cliente, clienteId, fecha: fechaPago, fechaAcreditacion, estado, medioPago, cheques, cuentaId, banco, importeBruto,
    aplicaciones, ...porTipo, otrosDescuentos, totalDescuentos, netoCobrado,
    observaciones: textoOpcional(datos.observaciones, "Las observaciones"),
    enlaceCorreo: enlaceOpcional(datos.enlaceCorreo, "Link al correo"),
  };

  const facturasAntes = existente ? aplicacionesDe(existente).map((a) => a.facturaId) : [];
  let cobro;
  if (existente) {
    existente.set(campos);
    if (!fechaAcreditacion) existente.set("fechaAcreditacion", undefined);
    if (!cuentaId) existente.set("cuentaId", undefined);
    if (!clienteId) existente.set("clienteId", undefined);
    // Pasa al formato nuevo: las referencias únicas quedan en las aplicaciones.
    existente.set("facturaId", undefined);
    existente.set("ordenId", undefined);
    cobro = await existente.save();
  } else {
    cobro = await Cobro.create({ ...campos, userId });
  }

  await Retencion.deleteMany({ userId, cobroId: cobro._id });
  if (retenciones.length) await Retencion.insertMany(retenciones.map((r) => ({ ...r, userId, cobroId: cobro._id })));

  await syncCobroMovement(cobro);
  await recalcularFacturas([...facturasAntes, ...aplicaciones.map((a) => a.facturaId)], userId);
  // Si la transferencia ya está importada del banco, queda cruzada con este cobro.
  if (cobro.estado === "Acreditado" && cobro.fechaAcreditacion && cobro.netoCobrado > 0) {
    const dia = 86400000;
    await vincularMovimientos(userId, new Date(cobro.fechaAcreditacion.getTime() - 7 * dia), new Date(cobro.fechaAcreditacion.getTime() + 7 * dia));
  }
  return cobro;
};

export const eliminarCobro = async (userIdRaw: string, cobroId: string) => {
  const userId = new Types.ObjectId(userIdRaw);
  const cobro = await Cobro.findOneAndDelete({ _id: cobroId, userId });
  if (!cobro) return null;
  await Retencion.deleteMany({ userId, cobroId: cobro._id });
  await MovimientoBancario.updateMany({ userId, cobroId: cobro._id }, { $unset: { cobroId: 1 } });
  await deleteSourceMovement("cobro", cobro._id, userId);
  await recalcularFacturas(aplicacionesDe(cobro).map((a) => a.facturaId), userId);
  return cobro;
};

/** Datos de un cobro en el formato del formulario (para editarlo, incluidos los del formato anterior). */
export const cobroComoDatos = async (cobro: Datos & { _id: Id; userId: Id; importeBruto: number }) => {
  const docs = await Retencion.find({ userId: cobro.userId, cobroId: cobro._id }).lean();
  let retenciones: RetencionInput[] = docs.map((r) => ({ tipo: r.tipo, importe: r.importe, certificado: r.certificado, fecha: r.fecha, facturaId: r.facturaId, tipoRetencionId: r.tipoRetencionId, baseImponible: r.baseImponible }));
  // Formato anterior: los importes por impuesto estaban en el cobro, sin certificados.
  if (!docs.length) {
    const anteriores: Array<[(typeof TIPOS_RETENCION)[number], unknown]> = [["IIBB", cobro.iibb], ["Ganancias", cobro.ganancias], ["IVA", cobro.ivaRetenido], ["SUSS", cobro.suss]];
    retenciones = anteriores.filter(([, v]) => Number(v) > 0).map(([tipo, v]) => ({ tipo, importe: Number(v), certificado: "", fecha: cobro.fecha }));
  }
  return { ...cobro, aplicaciones: aplicacionesDe(cobro as never), retenciones };
};

// ----------------------------------------------------------------------
// Plazo de cobro: días entre la factura y la acreditación (dato de la empresa).
// ----------------------------------------------------------------------
export const obtenerPlazoCobro = async (userId: Id | string) => {
  const empresa = await Empresa.findOne({ userId }).select("plazoCobroDias").lean<{ plazoCobroDias?: number }>();
  return empresa?.plazoCobroDias ?? PLAZO_COBRO_PREDETERMINADO;
};

const DIA = 24 * 60 * 60 * 1000;

/** Fecha en que se espera el cobro de una factura y días de atraso (0 si todavía no venció). */
export const vencimientoCobro = (fechaFactura: Date | string, plazoDias: number, hoy = new Date()) => {
  const esperado = new Date(new Date(fechaFactura).getTime() + plazoDias * DIA);
  const hoyUtc = Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  const atraso = Math.floor((hoyUtc - esperado.getTime()) / DIA);
  return { cobroEsperado: esperado, diasAtraso: Math.max(0, atraso) };
};
