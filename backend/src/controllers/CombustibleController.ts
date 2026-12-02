import { Response } from "express";
import Combustible from "../Models/Combustible";
import { AuthRequest } from "../middleware/authMiddleware";
import {
  deleteSourceMovement,
  syncCombustibleMovement,
} from "../services/financialMovementService";
import { pick } from "../utils/pick";
import { responderErrorGuardado } from "../utils/httpErrors";
import { ajustarCargasAlPago, registrarCarga, validarCarga } from "../services/combustibleService";

const CAMPOS_CARGA = [
  "fecha",
  "tipo",
  "equipo",
  "operador",
  "litros",
  "precioLitro",
  "total",
  "observaciones",
  "maquinaId",
] as const;

// ===============================
// OBTENER TODAS LAS CARGAS
// ===============================

export const obtenerCargas = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const cargas = await Combustible.find({ userId: req.userId }).sort({
      fecha: -1,
    });

    res.json(cargas);
  } catch (error) {
    console.error(error);

    res.status(500).json({
      message: "Error al obtener las cargas.",
    });
  }
};

// ===============================
// OBTENER UNA CARGA
// ===============================

export const obtenerCarga = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const carga = await Combustible.findOne({ _id: req.params.id, userId: req.userId });

    if (!carga) {
      return res.status(404).json({
        message: "Carga no encontrada.",
      });
    }

    res.json(carga);
  } catch (error) {
    console.error(error);

    res.status(500).json({
      message: "Error al obtener la carga.",
    });
  }
};

// ===============================
// CREAR CARGA
// ===============================

export const crearCarga = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const nuevaCarga = await registrarCarga(req.userId!, pick(req.body, CAMPOS_CARGA));

    res.status(201).json(nuevaCarga);
  } catch (error) {
    responderErrorGuardado(res, error, "Error al crear la carga.");
  }
};

// ===============================
// ACTUALIZAR CARGA
// ===============================

export const actualizarCarga = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const existente = await Combustible.findOne({ _id: req.params.id, userId: req.userId });

    if (!existente) {
      return res.status(404).json({
        message: "Carga no encontrada.",
      });
    }

    // Se combinan los datos guardados con los enviados y se valida el resultado completo.
    const { maquinaId, ...datos } = await validarCarga({ ...existente.toObject(), ...pick(req.body, CAMPOS_CARGA) }, req.userId!);
    const carga = await Combustible.findOneAndUpdate(
      { _id: req.params.id, userId: req.userId },
      maquinaId ? { $set: { ...datos, maquinaId } } : { $set: datos, $unset: { maquinaId: 1 } },
      { new: true, runValidators: true }
    );

    if (!carga) {
      return res.status(404).json({ message: "Carga no encontrada." });
    }

    await syncCombustibleMovement(carga);
    // Si la carga viene de un pago del banco, el total vuelve a cuadrar con lo pagado.
    if (carga.movimientoBancarioId && (await ajustarCargasAlPago(req.userId!, carga.movimientoBancarioId))) {
      return res.json(await Combustible.findById(carga._id));
    }

    res.json(carga);
  } catch (error) {
    responderErrorGuardado(res, error, "Error al actualizar la carga.");
  }
};

// ===============================
// ELIMINAR CARGA
// ===============================

export const eliminarCarga = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const carga = await Combustible.findOneAndDelete({ _id: req.params.id, userId: req.userId });

    if (!carga) {
      return res.status(404).json({
        message: "Carga no encontrada.",
      });
    }

    await deleteSourceMovement("combustible", carga._id, carga.userId);

    res.json({
      message: "Carga eliminada correctamente.",
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      message: "Error al eliminar la carga.",
    });
  }
};
