import { Types } from "mongoose";
import Combustible from "../Models/Combustible";
import MovimientoBancario from "../Models/MovimientoBancario";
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

/**
 * Las cargas que salen de un pago del banco tienen que sumar exactamente lo pagado.
 * Los litros son aproximados (pago ÷ precio de referencia, con 2 decimales) y litros × precio
 * deja unos pesos de diferencia: se reparten en proporción y la última carga absorbe el redondeo.
 * Solo corrige diferencias de redondeo; si la diferencia es mayor (por ejemplo, una carga corregida
 * a mano con la factura) no la toca.
 */
export const ajustarCargasAlPago = async (userId: string | Types.ObjectId, movimientoId: string | Types.ObjectId) => {
  const mov = await MovimientoBancario.findOne({ _id: movimientoId, userId }).select("importe").lean<{ importe: number }>();
  if (!mov) return 0;
  const cargas = await Combustible.find({ userId, movimientoBancarioId: movimientoId }).sort({ _id: 1 });
  if (!cargas.length) return 0;
  const pagado = round2(Math.abs(mov.importe));
  const suma = round2(cargas.reduce((s, c) => s + c.total, 0));
  const diferencia = round2(pagado - suma);
  const toleranciaRedondeo = cargas.reduce((s, c) => s + c.precioLitro * 0.005, 0) + 0.01;
  if (Math.abs(diferencia) < 0.005 || Math.abs(diferencia) > toleranciaRedondeo || suma <= 0) return 0;
  let asignado = 0;
  for (const [i, c] of cargas.entries()) {
    const nuevo = i === cargas.length - 1 ? round2(pagado - asignado) : round2((c.total / suma) * pagado);
    asignado = round2(asignado + nuevo);
    if (nuevo === c.total) continue;
    c.total = nuevo;
    await c.save();
    await syncCombustibleMovement(c);
  }
  return cargas.length;
};

/** Repasa todos los pagos de combustible del banco y ajusta sus cargas al importe pagado. */
export const ajustarTodasLasCargasAlBanco = async (userId: string) => {
  const ids = await Combustible.distinct("movimientoBancarioId", { userId, movimientoBancarioId: { $exists: true, $ne: null } });
  let pagos = 0;
  for (const id of ids) if (await ajustarCargasAlPago(userId, id)) pagos++;
  return { pagosRevisados: ids.length, pagosAjustados: pagos };
};
