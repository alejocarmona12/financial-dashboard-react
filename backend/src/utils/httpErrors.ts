import { Response } from "express";
import { DatosInvalidosError } from "./validation";

// Respuesta uniforme para errores de guardado: los errores de validación y
// los duplicados se informan al usuario; el resto se registra en el servidor
// sin exponer detalles internos.
export const responderErrorGuardado = (
  res: Response,
  error: any,
  mensajeGenerico: string,
  mensajeDuplicado = "Ya existe un registro con ese número."
) => {
  if (error instanceof DatosInvalidosError) {
    return res.status(400).json({ message: error.message });
  }

  if (error?.name === "ValidationError" || error?.name === "CastError") {
    return res.status(400).json({ message: "Revisá los datos ingresados: hay campos inválidos o incompletos." });
  }

  if (error?.code === 11000) {
    return res.status(400).json({ message: mensajeDuplicado });
  }

  console.error(error);
  return res.status(500).json({ message: mensajeGenerico });
};
