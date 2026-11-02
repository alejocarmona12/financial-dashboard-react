import { Types } from "mongoose";
import Combustible from "../Models/Combustible";
import { Maquina } from "../Models/catalogos";
import { syncCombustibleMovement } from "./financialMovementService";
import { DatosInvalidosError, fecha, importe, opcion, round2, texto, textoOpcional } from "../utils/validation";

// Cargas de combustible: un único lugar para validar y registrar (pantalla Combustible e importación del banco).
export const TIPOS_EQUIPO = ["camioneta", "tractor", "maquina"] as const;

/** Valida la carga completa y calcula el total en el servidor (litros × precio). */
export const validarCarga = async (datos: Record<string, unknown>, userId: string) => {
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
    tipo: opcion(datos.tipo, TIPOS_EQUIPO, "El tipo de equipo"),
    equipo: texto(datos.equipo, "El equipo", { max: 120 }),
    operador: texto(datos.operador, "El operador", { max: 120 }),
    litros,
    precioLitro,
    total: round2(litros * precioLitro),
    observaciones: textoOpcional(datos.observaciones, "Las observaciones"),
  };
};

/** Crea una carga (y su gasto en Finanzas). `extra` permite vincularla a un movimiento del banco. */
export const registrarCarga = async (userId: string, datos: Record<string, unknown>, extra: { movimientoBancarioId?: Types.ObjectId } = {}) => {
  const carga = new Combustible({ ...(await validarCarga(datos, userId)), ...extra, userId });
  await carga.save();
  await syncCombustibleMovement(carga);
  return carga;
};
