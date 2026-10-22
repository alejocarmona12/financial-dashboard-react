import { Response } from "express";
import Transaction from "../Models/Transaction";
import { AuthRequest } from "../middleware/authMiddleware";
import { pick } from "../utils/pick";
import { responderErrorGuardado } from "../utils/httpErrors";
import { booleano, enlaceOpcional, fechaTexto, importe, opcion, texto, textoOpcional } from "../utils/validation";

const validarTransaccion = (datos: Record<string, unknown>) => ({
  title: texto(datos.title, "El concepto", { max: 150 }),
  amount: importe(datos.amount, "Importe"),
  type: opcion(datos.type, ["income", "expense"] as const, "El tipo de movimiento"),
  category: texto(datos.category, "La categoría", { max: 80 }),
  description: textoOpcional(datos.description, "La descripción"),
  date: fechaTexto(datos.date, "La fecha"),
  hasIVA: booleano(datos.hasIVA),
  proveedor: textoOpcional(datos.proveedor, "El proveedor", { max: 120 }),
  comprobante: textoOpcional(datos.comprobante, "El número de factura", { max: 60 }),
  enlaceCorreo: enlaceOpcional(datos.enlaceCorreo, "Link al correo"),
});

// Solo estos campos se aceptan desde el formulario. El origen del movimiento
// (sourceType/sourceId) y el usuario los define el servidor.
const CAMPOS_TRANSACCION = [
  "title",
  "amount",
  "type",
  "category",
  "description",
  "date",
  "hasIVA",
  "proveedor",
  "comprobante",
  "enlaceCorreo",
] as const;

// ===============================
// OBTENER TODAS LAS TRANSACCIONES
// ===============================

export const obtenerTransacciones = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const transacciones = await Transaction.find({ userId: req.userId }).sort({
      date: -1,
    });

    res.json(transacciones);
  } catch (error) {
    console.error(error);

    res.status(500).json({
      message: "Error al obtener las transacciones",
    });
  }
};

// ===============================
// CREAR TRANSACCIÓN
// ===============================

export const crearTransaccion = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const transaccion = new Transaction({
      ...validarTransaccion(pick(req.body, CAMPOS_TRANSACCION)),
      userId: req.userId,
      sourceType: "manual",
    });

    await transaccion.save();

    res.status(201).json(transaccion);
  } catch (error) {
    responderErrorGuardado(res, error, "Error al crear la transacción");
  }
};

// ===============================
// ACTUALIZAR TRANSACCIÓN
// ===============================

export const actualizarTransaccion = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const existente = await Transaction.findOne({
      _id: req.params.id,
      userId: req.userId,
    });

    if (!existente) {
      return res.status(404).json({
        message: "Transacción no encontrada",
      });
    }

    if (existente.sourceType && existente.sourceType !== "manual") {
      return res.status(400).json({
        message: "Los movimientos vinculados se editan desde su módulo de origen.",
      });
    }

    const datos = validarTransaccion({ ...existente.toObject(), ...pick(req.body, CAMPOS_TRANSACCION) });
    const transaccion = await Transaction.findOneAndUpdate({
      _id: req.params.id,
      userId: req.userId,
    }, datos, {
      new: true,
      runValidators: true,
    });

    res.json(transaccion);
  } catch (error) {
    responderErrorGuardado(res, error, "Error al actualizar la transacción");
  }
};

// ===============================
// ELIMINAR TRANSACCIÓN
// ===============================

export const eliminarTransaccion = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const transaccion =
      await Transaction.findOne({ _id: req.params.id, userId: req.userId });

    if (!transaccion) {
      return res.status(404).json({
        message: "Transacción no encontrada",
      });
    }

    if (transaccion.sourceType && transaccion.sourceType !== "manual") {
      return res.status(400).json({
        message: "Los movimientos vinculados se eliminan desde su módulo de origen.",
      });
    }

    await transaccion.deleteOne();

    res.json({
      message: "Transacción eliminada correctamente",
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      message: "Error al eliminar la transacción",
    });
  }
};
