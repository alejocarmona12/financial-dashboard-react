import { Response } from "express";
import path from "path";
import Orden from "../Models/Orden";
import Cobro from "../Models/Cobro";
import DetalleOrdenCompra from "../Models/DetalleOrdenCompra";
import Factura from "../Models/Factura";
import Retencion from "../Models/Retencion";
import { AuthRequest } from "../middleware/authMiddleware";
import {
  deleteSourceMovement,
  syncOrdenMovement,
} from "../services/financialMovementService";
import { UPLOADS_DIR } from "../middleware/upload";
import { pick } from "../utils/pick";
import { responderErrorGuardado } from "../utils/httpErrors";
import { enlaceOpcional, fecha, importe, opcion, texto, textoOpcional } from "../utils/validation";

const ESTADOS_ORDEN = ["Pendiente", "Facturada", "Cobrada", "Cancelada"] as const;

// Valida los datos de la orden (completos: se combinan con los guardados al editar).
export const validarOrden = (datos: Record<string, unknown>) => {
  const estado = opcion(datos.estado ?? "Pendiente", ESTADOS_ORDEN, "El estado");
  const validados: Record<string, unknown> = {
    numero: texto(datos.numero, "El número de orden", { max: 60 }),
    cliente: texto(datos.cliente, "El cliente", { max: 150 }),
    finca: textoOpcional(datos.finca, "La finca", { max: 150 }),
    fecha: fecha(datos.fecha, "La fecha de la orden"),
    estado,
    total: importe(datos.total, "Total", { mayorACero: false }),
    descripcion: textoOpcional(datos.descripcion, "La descripción", { max: 5000 }),
    enlaceCorreo: enlaceOpcional(datos.enlaceCorreo, "Link al correo"),
  };
  if (datos.fechaFactura) validados.fechaFactura = fecha(datos.fechaFactura, "La fecha de factura");
  if (estado === "Cobrada" || datos.fechaCobro) validados.fechaCobro = fecha(datos.fechaCobro, "La fecha de cobro");
  return validados;
};

// Campos que el usuario puede cargar o editar. userId, archivo y factura
// nunca se toman del body.
const CAMPOS_ORDEN = [
  "numero",
  "cliente",
  "finca",
  "fecha",
  "estado",
  "total",
  "descripcion",
  "enlaceCorreo",
  "fechaFactura",
  "fechaCobro",
] as const;

// ===============================
// Crear una nueva orden
// ===============================
export const crearOrden = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const files = req.files as {
      [key: string]: Express.Multer.File[];
    };

    const datos: Record<string, unknown> = {
      ...validarOrden(pick(req.body, CAMPOS_ORDEN)),
      userId: req.userId,

      archivo:
        files?.archivo?.[0]?.filename || null,

      factura:
        files?.factura?.[0]?.filename || null,
    };

    const nuevaOrden = new Orden(datos);

    await nuevaOrden.save();
    await syncOrdenMovement(nuevaOrden);

    res.status(201).json({
      message: "Orden creada correctamente",
      orden: nuevaOrden,
    });
  } catch (error: any) {
    responderErrorGuardado(
      res,
      error,
      "Error al crear la orden",
      "Ya existe una orden con ese número."
    );
  }
};

// ===============================
// Obtener todas las órdenes
// ===============================
export const obtenerOrdenes = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const ordenes = await Orden.find({ userId: req.userId }).sort({
      createdAt: -1,
    });

    res.json(ordenes);
  } catch (error) {
    res.status(500).json({
      message: "Error al obtener las órdenes",
    });
  }
};

// ===============================
// Actualizar orden
// ===============================
export const actualizarOrden = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { id } = req.params;

    const files = req.files as {
      [key: string]: Express.Multer.File[];
    };

    const existente = await Orden.findOne({ _id: id, userId: req.userId });

    if (!existente) {
      return res.status(404).json({ message: "Orden no encontrada" });
    }

    // Se combinan los datos guardados con los enviados y se valida el resultado.
    const datosActualizados: Record<string, unknown> = validarOrden({
      ...existente.toObject(),
      ...pick(req.body, CAMPOS_ORDEN),
    });

    // Solo actualiza el PDF de la Orden de Compra
    if (files?.archivo?.length) {
      datosActualizados.archivo =
        files.archivo[0].filename;
    }

    const ordenActualizada =
      await Orden.findOneAndUpdate(
        { _id: id, userId: req.userId },
        datosActualizados,
        {
          new: true,
          runValidators: true,
        }
      );

    if (!ordenActualizada) {
      return res.status(404).json({
        message: "Orden no encontrada",
      });
    }

    await syncOrdenMovement(ordenActualizada);

    res.json({
      message: "Orden actualizada correctamente",
      orden: ordenActualizada,
    });
  } catch (error) {
    responderErrorGuardado(
      res,
      error,
      "Error al actualizar la orden",
      "Ya existe una orden con ese número."
    );
  }
};

// ===============================
// Subir factura
// ===============================
export const subirFactura = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { id } = req.params;

    const files = req.files as {
      [key: string]: Express.Multer.File[];
    };

    if (!files?.factura?.length) {
      return res.status(400).json({
        message: "Debe seleccionar un PDF.",
      });
    }

    const orden =
      await Orden.findOne({ _id: id, userId: req.userId });

    if (!orden) {
      return res.status(404).json({
        message: "Orden no encontrada.",
      });
    }

    orden.factura =
      files.factura[0].filename;

    orden.fechaFactura = req.body.fechaFactura
      ? fecha(req.body.fechaFactura, "La fecha de factura")
      : new Date();

    // Cambiar automáticamente el estado
    orden.estado = "Facturada";

    await orden.save();
    await syncOrdenMovement(orden);

    res.json({
      message:
        "Factura subida correctamente.",
      orden,
    });
  } catch (error) {
    responderErrorGuardado(res, error, "Error al subir la factura.");
  }
};

// ===============================
// Eliminar orden
// ===============================
export const eliminarOrden = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { id } = req.params;

    const existente = await Orden.findOne({ _id: id, userId: req.userId }).select("_id");
    if (!existente) {
      return res.status(404).json({
        message: "Orden no encontrada",
      });
    }
    // Las órdenes de pago del módulo Cobros pueden pagar facturas de varias órdenes:
    // no se borran en cascada. Primero hay que eliminar esos cobros.
    if (await Cobro.exists({ userId: req.userId, "aplicaciones.ordenId": existente._id })) {
      return res.status(400).json({
        message: "La orden tiene cobros registrados en el módulo Cobros. Eliminá primero esas órdenes de pago.",
      });
    }

    const orden =
      await Orden.findOneAndDelete({ _id: id, userId: req.userId });

    if (!orden) {
      return res.status(404).json({
        message: "Orden no encontrada",
      });
    }

    await deleteSourceMovement("orden", orden._id, orden.userId);
    const cobros = await Cobro.find({ ordenId: orden._id, userId: orden.userId });
    await Promise.all(cobros.map((cobro) => deleteSourceMovement("cobro", cobro._id, orden.userId)));
    await Promise.all([
      DetalleOrdenCompra.deleteMany({ ordenId: orden._id, userId: orden.userId }),
      Factura.deleteMany({ ordenId: orden._id, userId: orden.userId }),
      Retencion.deleteMany({ userId: orden.userId, $or: [{ ordenId: orden._id }, { cobroId: { $in: cobros.map((c) => c._id) } }] }),
      Cobro.deleteMany({ ordenId: orden._id, userId: orden.userId }),
    ]);

    res.json({
      message:
        "Orden eliminada correctamente",
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      message:
        "Error al eliminar la orden",
    });
  }
};

// ===============================
// Descargar PDF de la orden (OC o factura)
// Solo el dueño de la orden puede acceder a sus archivos.
// ===============================
export const descargarDocumentoOrden = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const tipo = req.params.tipo;

    if (tipo !== "archivo" && tipo !== "factura") {
      return res.status(400).json({ message: "Tipo de documento inválido." });
    }

    const orden = await Orden.findOne({ _id: req.params.id, userId: req.userId });

    if (!orden) {
      return res.status(404).json({ message: "Orden no encontrada." });
    }

    const nombre = orden[tipo];

    if (!nombre) {
      return res.status(404).json({ message: "La orden no tiene ese documento cargado." });
    }

    // basename evita rutas como ../../ aunque el nombre venga alterado.
    const ruta = path.join(UPLOADS_DIR, path.basename(nombre));

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${tipo}-${orden.numero.replace(/[^\w.-]/g, "_")}.pdf"`);
    res.sendFile(ruta, (error) => {
      if (error && !res.headersSent) {
        res.status(404).json({ message: "El archivo ya no está disponible en el servidor." });
      }
    });
  } catch (error) {
    responderErrorGuardado(res, error, "Error al obtener el documento.");
  }
};
