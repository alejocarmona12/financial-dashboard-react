import { Response } from "express";
import { Types } from "mongoose";
import Factura from "../Models/Factura";
import Orden from "../Models/Orden";
import { AuthRequest } from "../middleware/authMiddleware";
import { lookupPagosDeFactura, obtenerPlazoCobro, vencimientoCobro } from "../services/cobroService";
import { eliminarFactura, guardarFactura } from "../services/facturaService";
import { responderErrorGuardado } from "../utils/httpErrors";

const round2 = (value: number) => Math.round(value * 100) / 100;

// ===============================
// LISTADO DE FACTURACIÓN (solo lectura)
// Facturas emitidas con lo cobrado y el saldo de cada una. Incluye las
// órdenes facturadas por el circuito anterior (sin documento Factura),
// marcadas como tales y sin detalle de IVA, para no perder información.
// ===============================
export const listarFacturacion = async (req: AuthRequest, res: Response) => {
  try {
    const userId = new Types.ObjectId(req.userId);

    const plazo = await obtenerPlazoCobro(userId);
    const [facturas, ordenesAnteriores] = await Promise.all([
      Factura.aggregate<{
        _id: Types.ObjectId; numero: string; fecha: Date; cliente: string; neto: number; iva: number; total: number; estado: string;
        ordenId?: Types.ObjectId; ordenNumero?: string; observaciones?: string; enlaceCorreo?: string; cobradoBruto: number; cobradoNeto: number; descuentos: number; cobros: number;
      }>([
        { $match: { userId } },
        lookupPagosDeFactura(),
        { $lookup: { from: "ordens", localField: "ordenId", foreignField: "_id", as: "orden" } },
        {
          $project: {
            numero: 1, fecha: 1, cliente: 1, neto: 1, iva: 1, total: 1, estado: 1, ordenId: 1, observaciones: 1, enlaceCorreo: 1,
            ordenNumero: { $first: "$orden.numero" },
            cobradoBruto: { $ifNull: [{ $first: "$pagos.bruto" }, 0] },
            cobradoNeto: { $ifNull: [{ $first: "$pagos.neto" }, 0] },
            descuentos: { $ifNull: [{ $first: "$pagos.descuentos" }, 0] },
            cobros: { $ifNull: [{ $first: "$pagos.cantidad" }, 0] },
          },
        },
        { $sort: { fecha: -1 } },
      ]),
      Orden.aggregate<{ _id: Types.ObjectId; numero: string; cliente: string; fecha: Date; fechaFactura?: Date; fechaCobro?: Date; total: number; estado: string }>([
        { $match: { userId, estado: { $in: ["Facturada", "Cobrada"] } } },
        { $lookup: { from: "facturas", localField: "_id", foreignField: "ordenId", as: "facturas" } },
        { $match: { facturas: { $eq: [] } } },
        { $project: { numero: 1, cliente: 1, fecha: 1, fechaFactura: 1, fechaCobro: 1, total: 1, estado: 1 } },
      ]),
    ]);

    const items = [
      ...facturas.map((item) => {
        const saldo = item.estado === "Cancelada" ? 0 : Math.max(0, round2(item.total - item.cobradoBruto));
        const venc = vencimientoCobro(item.fecha, plazo);
        return {
          cobroEsperado: venc.cobroEsperado,
          diasAtraso: saldo > 0 ? venc.diasAtraso : 0,
          id: item._id.toString(),
          origen: "factura" as const,
          numero: item.numero,
          fecha: item.fecha,
          cliente: item.cliente,
          ordenId: item.ordenId?.toString(),
          ordenNumero: item.ordenNumero ?? null,
          observaciones: item.observaciones ?? "",
          enlaceCorreo: item.enlaceCorreo ?? "",
          neto: item.neto,
          iva: item.iva,
          total: item.total,
          cobradoBruto: round2(item.cobradoBruto),
          cobradoNeto: round2(item.cobradoNeto),
          descuentos: round2(item.descuentos),
          cobros: item.cobros,
          saldo,
          estado: item.estado,
        };
      }),
      ...ordenesAnteriores.map((orden) => ({
        id: `orden-${orden._id.toString()}`,
        origen: "orden" as const,
        numero: null,
        fecha: orden.fechaFactura ?? orden.fecha,
        cliente: orden.cliente,
        ordenId: orden._id.toString(),
        ordenNumero: orden.numero,
        neto: null,
        iva: null,
        total: orden.total,
        cobradoBruto: orden.estado === "Cobrada" ? orden.total : 0,
        cobradoNeto: orden.estado === "Cobrada" ? orden.total : 0,
        descuentos: 0,
        cobros: orden.estado === "Cobrada" ? 1 : 0,
        saldo: orden.estado === "Cobrada" ? 0 : orden.total,
        estado: orden.estado === "Cobrada" ? "Pagada" : "Pendiente",
      })),
    ].sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());

    res.json(items);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "No se pudo obtener la facturación." });
  }
};

// ===============================
// ALTA, EDICIÓN Y BAJA de facturas (con o sin orden de compra)
// ===============================
export const crearFactura = async (req: AuthRequest, res: Response) => {
  try {
    res.status(201).json(await guardarFactura(req.userId!, req.body ?? {}));
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo guardar la factura.");
  }
};

export const actualizarFactura = async (req: AuthRequest, res: Response) => {
  try {
    res.json(await guardarFactura(req.userId!, req.body ?? {}, String(req.params.id)));
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo actualizar la factura.");
  }
};

export const borrarFactura = async (req: AuthRequest, res: Response) => {
  try {
    const factura = await eliminarFactura(req.userId!, String(req.params.id));
    if (!factura) return res.status(404).json({ message: "No se encontró la factura." });
    res.json({ message: "Factura eliminada." });
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo eliminar la factura.");
  }
};
