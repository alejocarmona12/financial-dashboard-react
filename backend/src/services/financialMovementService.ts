import { Types } from "mongoose";
import Transaction from "../Models/Transaction";
import Cobro from "../Models/Cobro";

type FinancialSource = "orden" | "combustible" | "cobro" | "mantenimiento";

interface SourceMovement {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  date: Date;
  amount: number;
  title: string;
  category: string;
  description: string;
  type: "income" | "expense";
  hasIVA?: boolean;
  proveedor?: string;
  comprobante?: string;
  enlaceCorreo?: string;
}

const toTransactionDate = (date: Date) => date.toISOString().slice(0, 10);

const syncMovement = async (
  sourceType: FinancialSource,
  movement: SourceMovement
) => {
  await Transaction.findOneAndUpdate(
    { userId: movement.userId, sourceType, sourceId: movement._id },
    {
      title: movement.title,
      amount: movement.amount,
      type: movement.type,
      category: movement.category,
      description: movement.description,
      date: toTransactionDate(movement.date),
      hasIVA: movement.hasIVA ?? false,
      proveedor: movement.proveedor ?? "",
      comprobante: movement.comprobante ?? "",
      enlaceCorreo: movement.enlaceCorreo ?? "",
      sourceType,
      sourceId: movement._id,
      userId: movement.userId,
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
};

export const syncCombustibleMovement = async (carga: {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  fecha: Date;
  total: number;
  equipo: string;
  operador: string;
}) =>
  syncMovement("combustible", {
    _id: carga._id,
    userId: carga.userId,
    date: carga.fecha,
    amount: carga.total,
    title: `Combustible · ${carga.equipo}`,
    category: "Combustible",
    description: `Carga registrada para ${carga.equipo} (${carga.operador})`,
    type: "expense",
  });

export const syncOrdenMovement = async (orden: {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  estado: string;
  fechaCobro?: Date | null;
  total: number;
  numero: string;
  cliente: string;
}) => {
  // Si la orden ya tiene cobros acreditados, el ingreso real está en esos
  // cobros (importe neto en banco). No se vuelve a registrar el total de la
  // orden: eso duplicaba el ingreso al editar una orden ya cobrada.
  const tieneCobrosAcreditados = await Cobro.exists({
    userId: orden.userId,
    estado: "Acreditado",
    $or: [{ ordenId: orden._id }, { "aplicaciones.ordenId": orden._id }],
  });

  if (orden.estado !== "Cobrada" || !orden.fechaCobro || tieneCobrosAcreditados) {
    await Transaction.deleteOne({
      userId: orden.userId,
      sourceType: "orden",
      sourceId: orden._id,
    });
    return;
  }

  await syncMovement("orden", {
    _id: orden._id,
    userId: orden.userId,
    date: orden.fechaCobro,
    amount: orden.total,
    title: `Cobro orden ${orden.numero}`,
    category: "Órdenes cobradas",
    description: `Cobro de ${orden.cliente}`,
    type: "income",
  });
};

// El ingreso se registra únicamente cuando el dinero queda acreditado. La OC
// y la factura son documentos comerciales, no movimientos contables.
export const syncCobroMovement = async (cobro: {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  ordenId?: Types.ObjectId | null;
  aplicaciones?: Array<{ ordenId?: Types.ObjectId | null }>;
  numeroOrdenPago: string;
  cliente?: string | null;
  fecha: Date;
  fechaAcreditacion?: Date | null;
  netoCobrado: number;
  estado: string;
}) => {
  // Sin acreditar, o sin plata (una nota de crédito aplicada a la factura): no hay ingreso.
  if (cobro.estado !== "Acreditado" || !cobro.fechaAcreditacion || cobro.netoCobrado <= 0) {
    await deleteSourceMovement("cobro", cobro._id, cobro.userId);
    return;
  }
  // Las órdenes pagadas no registran ingreso propio: el ingreso es esta transferencia.
  const ordenes = new Set<string>();
  if (cobro.ordenId) ordenes.add(String(cobro.ordenId));
  for (const a of cobro.aplicaciones ?? []) if (a.ordenId) ordenes.add(String(a.ordenId));
  for (const id of ordenes) await deleteSourceMovement("orden", new Types.ObjectId(id), cobro.userId);
  await syncMovement("cobro", {
    _id: cobro._id,
    userId: cobro.userId,
    date: cobro.fechaAcreditacion,
    amount: cobro.netoCobrado,
    title: `Cobro acreditado ${cobro.numeroOrdenPago}`,
    category: "Cobros de órdenes",
    description: cobro.cliente ? `Transferencia de ${cobro.cliente} (neto de retenciones)` : "Importe neto acreditado en banco",
    type: "income",
  });
};

export const deleteSourceMovement = async (
  sourceType: FinancialSource,
  sourceId: Types.ObjectId,
  userId: Types.ObjectId
) => {
  await Transaction.deleteOne({ userId, sourceType, sourceId });
};

/** Gasto de un mantenimiento de máquina (se edita desde Mantenimiento, no desde Gastos). */
export const syncMantenimientoMovement = async (m: {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  fecha: Date;
  importe: number;
  maquina: string;
  descripcion: string;
  tipo: string;
  hasIVA: boolean;
  proveedor: string;
  comprobante: string;
  enlaceCorreo: string;
}) =>
  syncMovement("mantenimiento", {
    _id: m._id,
    userId: m.userId,
    date: m.fecha,
    amount: m.importe,
    title: `Mantenimiento ${m.maquina}: ${m.descripcion}`.slice(0, 150),
    category: "Mantenimiento de máquinas",
    description: `${m.tipo} · ${m.maquina}`,
    type: "expense",
    hasIVA: m.hasIVA,
    proveedor: m.proveedor,
    comprobante: m.comprobante,
    enlaceCorreo: m.enlaceCorreo,
  });
