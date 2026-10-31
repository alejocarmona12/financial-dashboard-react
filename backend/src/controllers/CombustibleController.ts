import { Response } from "express";
import { Types } from "mongoose";
import Combustible from "../Models/Combustible";
import { Maquina } from "../Models/catalogos";
import { AuthRequest } from "../middleware/authMiddleware";
import {
  deleteSourceMovement,
  syncCombustibleMovement,
} from "../services/financialMovementService";
import { pick } from "../utils/pick";
import { responderErrorGuardado } from "../utils/httpErrors";
import { DatosInvalidosError, fecha, importe, opcion, round2, texto, textoOpcional } from "../utils/validation";

const TIPOS = ["camioneta", "tractor", "maquina"] as const;

// Valida la carga completa y calcula el total en el servidor (litros × precio).
const validarCarga = async (datos: Record<string, unknown>, userId: string) => {
  const litros = importe(datos.litros, "Litros");
  const precioLitro = importe(datos.precioLitro, "Precio por litro");
  let maquinaId: Types.ObjectId | undefined;
  if (datos.maquinaId) {
    if (!Types.ObjectId.isValid(String(datos.maquinaId))) throw new DatosInvalidosError("Máquina: el valor no es válido.");
    maquinaId = new Types.ObjectId(String(datos.maquinaId));
    if (!(await Maquina.exists({ _id: maquinaId, userId }))) throw new DatosInvalidosError("La máquina no existe.");
  }
  return {
    maquinaId,
    fecha: fecha(datos.fecha, "La fecha"),
    tipo: opcion(datos.tipo, TIPOS, "El tipo de equipo"),
    equipo: texto(datos.equipo, "El equipo", { max: 120 }),
    operador: texto(datos.operador, "El operador", { max: 120 }),
    litros,
    precioLitro,
    total: round2(litros * precioLitro),
    observaciones: textoOpcional(datos.observaciones, "Las observaciones"),
  };
};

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
    const nuevaCarga = new Combustible({ ...(await validarCarga(pick(req.body, CAMPOS_CARGA), req.userId!)), userId: req.userId });

    await nuevaCarga.save();
    await syncCombustibleMovement(nuevaCarga);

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
