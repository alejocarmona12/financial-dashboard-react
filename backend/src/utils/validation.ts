import { NextFunction, Request, Response } from "express";
import { Types } from "mongoose";

// Error de datos ingresados: se responde 400 con un mensaje claro para el usuario.
export class DatosInvalidosError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatosInvalidosError";
  }
}

const fail = (message: string): never => {
  throw new DatosInvalidosError(message);
};

export const round2 = (value: number) => Math.round(value * 100) / 100;

export const texto = (value: unknown, campo: string, { max = 200 } = {}) => {
  const result = String(value ?? "").trim();
  if (!result) fail(`${campo} es obligatorio.`);
  if (result.length > max) fail(`${campo} no puede superar los ${max} caracteres.`);
  return result;
};

export const textoOpcional = (value: unknown, campo: string, { max = 2000 } = {}) => {
  const result = String(value ?? "").trim();
  if (result.length > max) fail(`${campo} no puede superar los ${max} caracteres.`);
  return result;
};

export const importe = (value: unknown, campo: string, { mayorACero = true } = {}) => {
  const result = typeof value === "string" ? Number(value.replace(",", ".")) : Number(value);
  if (!Number.isFinite(result)) fail(`${campo}: ingresá un número válido.`);
  if (mayorACero ? result <= 0 : result < 0) fail(`${campo}: el valor debe ser ${mayorACero ? "mayor a cero" : "mayor o igual a cero"}.`);
  if (result > 1e13) fail(`${campo}: el valor es demasiado grande.`);
  return round2(result);
};

/** Fecha válida. Acepta "YYYY-MM-DD" o una fecha ISO. */
export const fecha = (value: unknown, campo: string) => {
  const raw = String(value ?? "").trim();
  if (!raw) fail(`${campo} es obligatoria.`);
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) fail(`${campo} no es una fecha válida.`);
  const year = date.getUTCFullYear();
  if (year < 2000 || year > 2100) fail(`${campo} está fuera de rango.`);
  return date;
};

/** Fecha como texto "YYYY-MM-DD" (formato que usan los movimientos de Finanzas). */
export const fechaTexto = (value: unknown, campo: string) => fecha(value, campo).toISOString().slice(0, 10);

export const opcion = <T extends string>(value: unknown, opciones: readonly T[], campo: string): T => {
  if (!opciones.includes(value as T)) fail(`${campo} no es válido.`);
  return value as T;
};

export const booleano = (value: unknown) => value === true || value === "true";

/**
 * Para router.param: un id con formato inválido responde 404 en lugar de
 * provocar un error interno al consultar la base.
 */
export const validarIdParam = (req: Request, res: Response, next: NextFunction, value: string) => {
  if (!Types.ObjectId.isValid(value)) {
    return res.status(404).json({ message: "El registro solicitado no existe." });
  }
  next();
};

/** Enlace opcional (ej. el correo de Gmail donde llegó el PDF). Solo https. */
export const enlaceOpcional = (value: unknown, campo: string) => {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  if (raw.length > 1000) fail(`${campo}: el enlace es demasiado largo.`);
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    fail(`${campo}: pegá el enlace completo (empieza con https://).`);
  }
  if (url!.protocol !== "https:") fail(`${campo}: el enlace tiene que empezar con https://.`);
  return url!.toString();
};
