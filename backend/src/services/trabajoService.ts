import { Types } from "mongoose";
import Orden from "../Models/Orden";
import DetalleOrdenCompra from "../Models/DetalleOrdenCompra";
import { round2 } from "../utils/validation";

/** Neto, IVA y total de un trabajo. Único lugar donde se calcula. */
export const calcularImportes = (cantidadPlantas: number, precioUnitario: number, alicuotaIva: number) => {
  const neto = round2(cantidadPlantas * precioUnitario);
  const iva = round2((neto * alicuotaIva) / 100);
  return { neto, iva, total: round2(neto + iva) };
};

/** Pago a cada integrante del equipo: plantas × pago por planta. Sin tarifa → null. */
export const calcularPagoEquipo = (cantidadPlantas: number, pagoPorPlanta: number | null, personaIds: string[]) => {
  if (pagoPorPlanta === null || pagoPorPlanta === undefined) {
    return { equipo: personaIds.map((personaId) => ({ personaId, importe: null })), costoPersonal: null };
  }
  const importe = round2(cantidadPlantas * pagoPorPlanta);
  return {
    equipo: personaIds.map((personaId) => ({ personaId, importe })),
    costoPersonal: round2(importe * personaIds.length),
  };
};

interface LaborTarifa {
  precioUnitario: number;
  pagoPorPlanta?: number | null;
  vigenteDesde?: Date | null;
  historialPrecios?: Array<{ precio?: number | null; pagoPorPlanta?: number | null; desde?: Date | null; hasta?: Date | null }>;
}

/**
 * Precio y pago de una labor vigentes en una fecha.
 * Devuelve null si la fecha es anterior a todas las vigencias registradas.
 */
export const tarifaVigente = (labor: LaborTarifa, fecha: Date) => {
  const t = fecha.getTime();
  if (!labor.vigenteDesde || t >= new Date(labor.vigenteDesde).getTime()) {
    return { precioUnitario: labor.precioUnitario, pagoPorPlanta: labor.pagoPorPlanta ?? null };
  }
  const tramo = (labor.historialPrecios ?? []).find(
    (h) => (!h.desde || t >= new Date(h.desde).getTime()) && (!h.hasta || t <= new Date(h.hasta).getTime())
  );
  if (!tramo || tramo.precio === undefined || tramo.precio === null) return null;
  return { precioUnitario: tramo.precio, pagoPorPlanta: tramo.pagoPorPlanta ?? null };
};

/** Total de la orden = suma de sus trabajos. Sin trabajos, se respeta el total cargado a mano. */
export const recalcularOrden = async (ordenId: Types.ObjectId, userId: string) => {
  const totals = await DetalleOrdenCompra.aggregate<{ neto: number; iva: number; total: number }>([
    { $match: { ordenId, userId: new Types.ObjectId(userId) } },
    { $group: { _id: null, neto: { $sum: "$neto" }, iva: { $sum: "$iva" }, total: { $sum: "$total" } } },
  ]);
  // Sin trabajos cargados no se toca el total: es el importe que el usuario
  // ingresó a mano en la orden. Antes se pisaba con 0 al abrir el expediente.
  if (!totals[0]) return { neto: 0, iva: 0, total: 0, tieneTrabajos: false };
  // Se redondea a centavos: la suma de decimales deja restos (ej. 15633885.309999999).
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const total = r2(totals[0].total);
  await Orden.updateOne({ _id: ordenId, userId }, { $set: { total } });
  return { neto: r2(totals[0].neto), iva: r2(totals[0].iva), total, tieneTrabajos: true };
};
