import { Response } from "express";
import { Types } from "mongoose";
import Orden from "../Models/Orden";
import DetalleOrdenCompra from "../Models/DetalleOrdenCompra";
import Factura from "../Models/Factura";
import Cobro from "../Models/Cobro";
import Retencion from "../Models/Retencion";
import { AuthRequest } from "../middleware/authMiddleware";
import { cobroComoDatos, eliminarCobro as eliminarCobroServicio, filtroCobrosDeFactura, filtroCobrosDeOrden, guardarCobro, type RetencionInput } from "../services/cobroService";
import { DatosInvalidosError } from "../utils/validation";
import { eliminarFactura as eliminarFacturaServicio, guardarFactura } from "../services/facturaService";
import { calcularImportes, calcularPagoEquipo, recalcularOrden } from "../services/trabajoService";

const number = (value: unknown, field: string) => {
  const parsed = Number(value ?? 0);
  if (!Number.isFinite(parsed) || parsed < 0) throw new Error(`${field} debe ser un número mayor o igual a cero.`);
  return parsed;
};

const requiredText = (value: unknown, field: string) => {
  const text = String(value ?? "").trim();
  if (!text) throw new Error(`${field} es obligatorio.`);
  return text;
};

const validDate = (value: unknown, field: string) => {
  const date = new Date(String(value ?? ""));
  if (Number.isNaN(date.getTime())) throw new Error(`${field} debe ser una fecha válida.`);
  return date;
};

const responderError = (res: Response, error: unknown, mensaje: string) =>
  res.status(error instanceof DatosInvalidosError ? 400 : 500).json({ message: error instanceof DatosInvalidosError ? error.message : mensaje });

const getOrden = (id: unknown, userId: string) =>
  Orden.findOne({ _id: String(id), userId });

// Se movió a services/trabajoService (se reexporta por compatibilidad).
export { recalcularOrden };

export const obtenerExpedienteOrden = async (req: AuthRequest, res: Response) => {
  try {
    const orden = await getOrden(req.params.id, req.userId!);
    if (!orden) return res.status(404).json({ message: "Orden no encontrada." });
    const [trabajos, facturas, cobros] = await Promise.all([
      DetalleOrdenCompra.find({ ordenId: orden._id, userId: req.userId }).sort({ createdAt: 1 }),
      Factura.find({ ordenId: orden._id, userId: req.userId }).sort({ fecha: -1 }),
      Cobro.find({ userId: req.userId, ...filtroCobrosDeOrden(orden._id) }).sort({ fecha: -1 }),
    ]);
    const resumen = await recalcularOrden(orden._id, req.userId!);
    // Retenciones de los cobros de esta orden (incluye las de OP que pagan varias facturas).
    // Las de una factura de otra orden (misma OP) no se muestran acá.
    const retencionesOrden = await Retencion.find({
      userId: req.userId,
      $or: [{ ordenId: orden._id }, { cobroId: { $in: cobros.map((c) => c._id) }, facturaId: { $exists: false } }],
    }).sort({ fecha: -1 });
    res.json({ orden: { ...orden.toObject(), total: resumen.tieneTrabajos ? resumen.total : orden.total }, resumen, trabajos, facturas, cobros, retenciones: retencionesOrden });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Error al obtener el expediente de la orden." });
  }
};

export const crearTrabajo = async (req: AuthRequest, res: Response) => {
  try {
    const orden = await getOrden(req.params.id, req.userId!);
    if (!orden) return res.status(404).json({ message: "Orden no encontrada." });
    const cantidadPlantas = number(req.body.cantidadPlantas, "Cantidad de plantas");
    const precioUnitario = number(req.body.precioUnitario, "Precio unitario");
    const alicuotaIva = number(req.body.alicuotaIva ?? 10.5, "Alícuota de IVA");
    const { neto, iva, total } = calcularImportes(cantidadPlantas, precioUnitario, alicuotaIva);
    const trabajo = await DetalleOrdenCompra.create({
      userId: req.userId, ordenId: orden._id, tipoTrabajo: requiredText(req.body.tipoTrabajo, "Tipo de trabajo"),
      laterales: number(req.body.laterales, "Laterales"), techo: number(req.body.techo, "Techo"),
      cantidadPlantas, precioUnitario, alicuotaIva, neto, iva, total,
      observaciones: String(req.body.observaciones ?? ""),
    });
    const resumen = await recalcularOrden(orden._id, req.userId!);
    res.status(201).json({ trabajo, resumen });
  } catch (error: any) {
    res.status(400).json({ message: error.message ?? "No se pudo crear el trabajo." });
  }
};

export const eliminarTrabajo = async (req: AuthRequest, res: Response) => {
  try {
    const trabajo = await DetalleOrdenCompra.findOneAndDelete({ _id: req.params.trabajoId, ordenId: req.params.id, userId: req.userId });
    if (!trabajo) return res.status(404).json({ message: "Trabajo no encontrado." });
    const resumen = await recalcularOrden(trabajo.ordenId!, req.userId!);
    res.json({ message: "Trabajo eliminado.", resumen });
  } catch (error) { res.status(500).json({ message: "No se pudo eliminar el trabajo." }); }
};

export const actualizarTrabajo = async (req: AuthRequest, res: Response) => {
  try {
    const trabajo = await DetalleOrdenCompra.findOne({ _id: req.params.trabajoId, ordenId: req.params.id, userId: req.userId });
    if (!trabajo) return res.status(404).json({ message: "Trabajo no encontrado." });
    const cantidadPlantas = req.body.cantidadPlantas === undefined ? trabajo.cantidadPlantas : number(req.body.cantidadPlantas, "Cantidad de plantas");
    const precioUnitario = req.body.precioUnitario === undefined ? trabajo.precioUnitario : number(req.body.precioUnitario, "Precio unitario");
    const alicuotaIva = req.body.alicuotaIva === undefined ? trabajo.alicuotaIva : number(req.body.alicuotaIva, "Alícuota de IVA");
    trabajo.tipoTrabajo = req.body.tipoTrabajo === undefined ? trabajo.tipoTrabajo : requiredText(req.body.tipoTrabajo, "Tipo de trabajo");
    trabajo.laterales = req.body.laterales === undefined ? trabajo.laterales : number(req.body.laterales, "Laterales");
    trabajo.techo = req.body.techo === undefined ? trabajo.techo : number(req.body.techo, "Techo");
    trabajo.cantidadPlantas = cantidadPlantas; trabajo.precioUnitario = precioUnitario; trabajo.alicuotaIva = alicuotaIva;
    Object.assign(trabajo, calcularImportes(cantidadPlantas, precioUnitario, alicuotaIva));
    // Si es un parte con tarifa de maquinista, el pago sigue a la cantidad de plantas.
    if (trabajo.equipo.length) {
      const pago = calcularPagoEquipo(cantidadPlantas, trabajo.pagoPorPlanta ?? null, trabajo.equipo.map((m) => String(m.personaId)));
      trabajo.set({ equipo: pago.equipo, costoPersonal: pago.costoPersonal });
    }
    if (req.body.observaciones !== undefined) trabajo.observaciones = String(req.body.observaciones);
    await trabajo.save();
    const resumen = await recalcularOrden(trabajo.ordenId!, req.userId!);
    res.json({ trabajo, resumen });
  } catch (error: any) { res.status(400).json({ message: error.message ?? "No se pudo actualizar el trabajo." }); }
};

export const crearFactura = async (req: AuthRequest, res: Response) => {
  try {
    const orden = await getOrden(req.params.id, req.userId!);
    if (!orden) return res.status(404).json({ message: "Orden no encontrada." });
    const factura = await guardarFactura(req.userId!, { ...req.body, ordenId: orden._id });
    res.status(201).json(factura);
  } catch (error) { responderError(res, error, "No se pudo crear la factura."); }
};

export const actualizarFactura = async (req: AuthRequest, res: Response) => {
  try {
    const factura = await Factura.findOne({ _id: req.params.facturaId, ordenId: req.params.id, userId: req.userId });
    if (!factura) return res.status(404).json({ message: "Factura no encontrada." });
    res.json(await guardarFactura(req.userId!, req.body, String(factura._id)));
  } catch (error) { responderError(res, error, "No se pudo actualizar la factura."); }
};

export const eliminarFactura = async (req: AuthRequest, res: Response) => {
  try {
    const factura = await Factura.findOne({ _id: req.params.facturaId, ordenId: req.params.id, userId: req.userId });
    if (!factura) return res.status(404).json({ message: "Factura no encontrada." });
    await eliminarFacturaServicio(req.userId!, String(factura._id));
    res.json({ message: "Factura eliminada." });
  } catch (error) { responderError(res, error, "No se pudo eliminar la factura."); }
};

// ----------------------------------------------------------------------
// Cobros y retenciones desde el expediente de la orden (API anterior).
// Se mantienen por compatibilidad y usan el mismo servicio que el módulo Cobros:
// un cobro del expediente es una orden de pago que paga una sola factura.
// ----------------------------------------------------------------------

const RETENCIONES_ANTERIORES: Array<["iibb" | "ganancias" | "ivaRetenido" | "suss", string]> = [["iibb", "IIBB"], ["ganancias", "Ganancias"], ["ivaRetenido", "IVA"], ["suss", "SUSS"]];


const cobroDeOrden = async (req: AuthRequest) =>
  Cobro.findOne({ _id: req.params.cobroId, userId: req.userId, ...filtroCobrosDeOrden(new Types.ObjectId(String(req.params.id))) }).lean();

export const crearCobro = async (req: AuthRequest, res: Response) => {
  try {
    const factura = Types.ObjectId.isValid(String(req.body.facturaId ?? ""))
      ? await Factura.findOne({ _id: req.body.facturaId, ordenId: req.params.id, userId: req.userId })
      : null;
    if (!factura) return res.status(400).json({ message: "Seleccioná la factura del cobro." });
    const retenciones = RETENCIONES_ANTERIORES.filter(([campo]) => Number(req.body[campo] ?? 0) > 0).map(([campo, tipo]) => ({ tipo, importe: req.body[campo] }));
    const cobro = await guardarCobro(req.userId!, { ...req.body, aplicaciones: [{ facturaId: factura._id, importe: req.body.importeBruto }], retenciones });
    res.status(201).json(cobro);
  } catch (error) { responderError(res, error, "No se pudo registrar el cobro."); }
};

export const actualizarCobro = async (req: AuthRequest, res: Response) => {
  try {
    const cobro = await cobroDeOrden(req);
    if (!cobro) return res.status(404).json({ message: "Cobro no encontrado." });
    const actual = await cobroComoDatos(cobro as never);
    // Si llegan importes por impuesto (formato anterior), reemplazan las retenciones de ese impuesto.
    let retenciones = actual.retenciones;
    for (const [campo, tipo] of RETENCIONES_ANTERIORES) {
      if (req.body[campo] === undefined) continue;
      retenciones = retenciones.filter((r) => r.tipo !== tipo);
      if (Number(req.body[campo]) > 0) retenciones.push({ tipo, importe: req.body[campo] });
    }
    const actualizado = await guardarCobro(req.userId!, { ...actual, ...req.body, aplicaciones: actual.aplicaciones, retenciones }, String(cobro._id));
    res.json(actualizado);
  } catch (error) { responderError(res, error, "No se pudo actualizar el cobro."); }
};

export const eliminarCobro = async (req: AuthRequest, res: Response) => {
  try {
    const cobro = await cobroDeOrden(req);
    if (!cobro) return res.status(404).json({ message: "Cobro no encontrado." });
    await eliminarCobroServicio(req.userId!, String(cobro._id));
    res.json({ message: "Cobro eliminado." });
  } catch (error) { responderError(res, error, "No se pudo eliminar el cobro."); }
};

/** Agrega, cambia o quita una retención y vuelve a guardar el cobro (recalcula la transferencia). */
const modificarRetenciones = async (req: AuthRequest, res: Response, cambio: (lista: RetencionInput[], docs: Array<{ _id: Types.ObjectId }>) => RetencionInput[]) => {
  const cobro = await cobroDeOrden(req);
  if (!cobro) {
    res.status(404).json({ message: "Cobro no encontrado." });
    return null;
  }
  const actual = await cobroComoDatos(cobro as never);
  const docs = await Retencion.find({ userId: req.userId, cobroId: cobro._id }).select("_id").lean();
  const nuevo = await guardarCobro(req.userId!, { ...actual, retenciones: cambio(actual.retenciones, docs) }, String(cobro._id));
  return nuevo;
};

export const crearRetencion = async (req: AuthRequest, res: Response) => {
  try {
    const cobro = await modificarRetenciones(req, res, (lista) => [...lista, { tipo: req.body.tipo, importe: req.body.importe, certificado: req.body.certificado, fecha: req.body.fecha }]);
    if (!cobro || res.headersSent) return;
    const retencion = await Retencion.findOne({ userId: req.userId, cobroId: cobro._id }).sort({ createdAt: -1, _id: -1 });
    res.status(201).json(retencion);
  } catch (error) { responderError(res, error, "No se pudo registrar la retención."); }
};

export const actualizarRetencion = async (req: AuthRequest, res: Response) => {
  try {
    const cobro = await modificarRetenciones(req, res, (lista, docs) => {
      const i = docs.findIndex((d) => String(d._id) === String(req.params.retencionId));
      if (i < 0) throw new DatosInvalidosError("Retención no encontrada.");
      const copia = [...lista];
      copia[i] = { ...copia[i], ...(req.body.tipo !== undefined && { tipo: req.body.tipo }), ...(req.body.importe !== undefined && { importe: req.body.importe }), ...(req.body.certificado !== undefined && { certificado: req.body.certificado }), ...(req.body.fecha !== undefined && { fecha: req.body.fecha }) };
      return copia;
    });
    if (!cobro || res.headersSent) return;
    res.json({ message: "Retención actualizada." });
  } catch (error) { responderError(res, error, "No se pudo actualizar la retención."); }
};

export const eliminarRetencion = async (req: AuthRequest, res: Response) => {
  try {
    const cobro = await modificarRetenciones(req, res, (lista, docs) => {
      const i = docs.findIndex((d) => String(d._id) === String(req.params.retencionId));
      if (i < 0) throw new DatosInvalidosError("Retención no encontrada.");
      return lista.filter((_, j) => j !== i);
    });
    if (!cobro || res.headersSent) return;
    res.json({ message: "Retención eliminada." });
  } catch (error) { responderError(res, error, "No se pudo eliminar la retención."); }
};
