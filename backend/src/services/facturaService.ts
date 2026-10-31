import { Types } from "mongoose";
import Factura from "../Models/Factura";
import Orden from "../Models/Orden";
import Cobro from "../Models/Cobro";
import TrabajoTaller from "../Models/TrabajoTaller";
import ComprobanteEmitido from "../Models/ComprobanteEmitido";
import { Cliente } from "../Models/catalogos";
import { recalcularOrden } from "./trabajoService";
import { vincularFacturaConEmitido } from "./importacionArcaService";
import { filtroCobrosDeFactura, recalcularEstadoOrden, recalcularFacturas } from "./cobroService";
import { DatosInvalidosError, enlaceOpcional, fecha, importe, texto, textoOpcional } from "../utils/validation";

// Alta y edición de facturas. Un único lugar para el expediente, el módulo Cobros y el importador.
type Datos = Record<string, unknown>;

const idOpcional = (value: unknown, campo: string) => {
  if (value === undefined || value === null || value === "") return undefined;
  if (!Types.ObjectId.isValid(String(value))) throw new DatosInvalidosError(`${campo}: el valor no es válido.`);
  return new Types.ObjectId(String(value));
};

/**
 * datos: numero, fecha, ordenId?, clienteId? / cliente?, neto?, iva?, total?, observaciones?
 * Si no se informan importes, se usan los de los trabajos de la orden (factura por el total de la OC).
 */
export const guardarFactura = async (userIdRaw: string, datos: Datos, facturaId?: string) => {
  const userId = new Types.ObjectId(userIdRaw);
  const existente = facturaId ? await Factura.findOne({ _id: facturaId, userId }) : null;
  if (facturaId && !existente) throw new DatosInvalidosError("No se encontró la factura.");
  const base = { ...(existente?.toObject() ?? {}), ...datos } as Datos;

  const numero = texto(base.numero, "El número de factura", { max: 60 });
  const fechaFactura = fecha(base.fecha, "La fecha de la factura");
  const ordenId = idOpcional(base.ordenId, "La orden de compra");
  const orden = ordenId ? await Orden.findOne({ _id: ordenId, userId }) : null;
  if (ordenId && !orden) throw new DatosInvalidosError("La orden de compra no existe.");

  // Cliente: el de la orden, el del catálogo o el texto informado.
  let cliente = textoOpcional(base.cliente, "El cliente", { max: 150 });
  const clienteId = idOpcional(base.clienteId, "El cliente");
  if (clienteId) {
    const c = await Cliente.findOne({ _id: clienteId, userId }).lean<{ nombre: string }>();
    if (!c) throw new DatosInvalidosError("El cliente no existe.");
    cliente = c.nombre;
  }
  if (!cliente && orden) cliente = orden.cliente;
  if (!cliente) throw new DatosInvalidosError("Indicá el cliente de la factura.");

  let neto: number, iva: number, total: number;
  const informados = [base.neto, base.iva, base.total].some((v) => v !== undefined && v !== null && v !== "");
  if (informados) {
    neto = importe(base.neto, "Neto", { mayorACero: false });
    iva = importe(base.iva, "IVA", { mayorACero: false });
    total = importe(base.total, "Total");
    if (Math.abs(neto + iva - total) > 0.05) throw new DatosInvalidosError("El total tiene que ser neto + IVA.");
  } else {
    if (!orden) throw new DatosInvalidosError("Indicá los importes de la factura o vinculala a una orden con trabajos.");
    const resumen = await recalcularOrden(orden._id, userIdRaw);
    if (!resumen.tieneTrabajos || resumen.total <= 0) throw new DatosInvalidosError("Agregá trabajos a la orden o indicá los importes de la factura.");
    ({ neto, iva, total } = resumen);
  }

  if (existente) {
    const cobrado = await Cobro.exists({ userId, ...filtroCobrosDeFactura(existente._id) });
    if (cobrado && Math.abs(existente.total - total) > 0.01) throw new DatosInvalidosError("La factura tiene cobros: no se puede cambiar su total. Eliminá o ajustá primero los cobros.");
  }

  const campos = { numero, fecha: fechaFactura, ordenId, cliente, clienteId, neto, iva, total, observaciones: textoOpcional(base.observaciones, "Las observaciones"), enlaceCorreo: enlaceOpcional(base.enlaceCorreo, "Link al correo") };
  const ordenAnterior = existente?.ordenId;
  let factura;
  if (existente) {
    existente.set(campos);
    if (!ordenId) existente.set("ordenId", undefined);
    if (!clienteId) existente.set("clienteId", undefined);
    if (base.estado === "Cancelada") existente.estado = "Cancelada";
    factura = await existente.save();
  } else {
    factura = await Factura.create({ ...campos, userId });
  }
  await recalcularFacturas([factura._id], userId);
  await vincularFacturaConEmitido(userId, factura);
  if (ordenAnterior && String(ordenAnterior) !== String(ordenId ?? "")) await recalcularEstadoOrden(ordenAnterior, userId);
  return factura;
};

export const eliminarFactura = async (userIdRaw: string, facturaId: string) => {
  const userId = new Types.ObjectId(userIdRaw);
  const factura = await Factura.findOne({ _id: facturaId, userId });
  if (!factura) return null;
  if (await Cobro.exists({ userId, ...filtroCobrosDeFactura(factura._id) })) throw new DatosInvalidosError("No se puede eliminar una factura con cobros vinculados.");
  const taller = await TrabajoTaller.findOne({ userId, facturaId: factura._id }).select("numero").lean<{ numero: string }>();
  if (taller) throw new DatosInvalidosError(`La factura está vinculada al trabajo de taller ${taller.numero}. Quitala de ese trabajo primero.`);
  await factura.deleteOne();
  await ComprobanteEmitido.updateMany({ userId, facturaId: factura._id }, { $unset: { facturaId: 1 } });
  if (factura.ordenId) await recalcularEstadoOrden(factura.ordenId, userId);
  return factura;
};
