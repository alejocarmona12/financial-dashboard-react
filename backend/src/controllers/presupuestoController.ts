import { Response } from "express";
import Presupuesto from "../Models/Presupuesto";
import { AuthRequest } from "../middleware/authMiddleware";

const estados = ["Borrador", "Enviado", "Aceptado", "Rechazado", "Vencido"] as const;
type Estado = typeof estados[number];

const vencimientoPendiente = async (userId: string) => {
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  await Presupuesto.updateMany({ userId, estado: "Enviado", vigencia: { $lt: hoy } }, { $set: { estado: "Vencido" } });
};

const fecha = (value: unknown, label: string) => {
  const parsed = new Date(String(value ?? ""));
  if (Number.isNaN(parsed.getTime())) throw new Error(`${label} debe ser una fecha válida.`);
  return parsed;
};

const texto = (value: unknown, label: string) => {
  const result = String(value ?? "").trim();
  if (!result) throw new Error(`${label} es obligatorio.`);
  return result;
};

const importe = (value: unknown) => {
  const result = Number(value);
  if (!Number.isFinite(result) || result <= 0) throw new Error("El importe total debe ser mayor a cero.");
  return result;
};

const puedeCambiarEstado = (actual: Estado, siguiente: Estado) => {
  if (actual === siguiente) return true;
  if (actual === "Borrador") return siguiente === "Enviado";
  if (actual === "Enviado") return siguiente === "Aceptado" || siguiente === "Rechazado";
  return false;
};

export const listarPresupuestos = async (req: AuthRequest, res: Response) => {
  try {
    await vencimientoPendiente(req.userId!);
    const estado = typeof req.query.estado === "string" && estados.includes(req.query.estado as Estado) ? req.query.estado : undefined;
    const busqueda = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const filtro: Record<string, unknown> = { userId: req.userId };
    if (estado) filtro.estado = estado;
    if (busqueda) filtro.$or = [{ numero: { $regex: busqueda, $options: "i" } }, { cliente: { $regex: busqueda, $options: "i" } }, { finca: { $regex: busqueda, $options: "i" } }];
    res.json(await Presupuesto.find(filtro).sort({ fecha: -1, createdAt: -1 }));
  } catch (error) { console.error(error); res.status(500).json({ message: "No se pudieron obtener los presupuestos." }); }
};

export const obtenerPresupuesto = async (req: AuthRequest, res: Response) => {
  try {
    await vencimientoPendiente(req.userId!);
    const presupuesto = await Presupuesto.findOne({ _id: req.params.id, userId: req.userId });
    if (!presupuesto) return res.status(404).json({ message: "Presupuesto no encontrado." });
    res.json(presupuesto);
  } catch (error) { res.status(500).json({ message: "No se pudo obtener el presupuesto." }); }
};

export const crearPresupuesto = async (req: AuthRequest, res: Response) => {
  try {
    const estado = req.body.estado === "Enviado" ? "Enviado" : "Borrador";
    const inicio = fecha(req.body.fecha, "La fecha");
    const vigencia = fecha(req.body.vigencia, "La vigencia");
    if (vigencia < inicio) throw new Error("La vigencia no puede ser anterior a la fecha del presupuesto.");
    const presupuesto = await Presupuesto.create({ userId: req.userId, numero: texto(req.body.numero, "El número"), cliente: texto(req.body.cliente, "El cliente"), finca: String(req.body.finca ?? "").trim(), fecha: inicio, vigencia, total: importe(req.body.total), estado, descripcion: texto(req.body.descripcion, "La descripción"), observaciones: String(req.body.observaciones ?? "").trim() });
    res.status(201).json(presupuesto);
  } catch (error: any) { res.status(400).json({ message: error.message ?? "No se pudo crear el presupuesto." }); }
};

export const actualizarPresupuesto = async (req: AuthRequest, res: Response) => {
  try {
    await vencimientoPendiente(req.userId!);
    const presupuesto = await Presupuesto.findOne({ _id: req.params.id, userId: req.userId });
    if (!presupuesto) return res.status(404).json({ message: "Presupuesto no encontrado." });
    const siguiente = req.body.estado as Estado | undefined;
    if (siguiente && (!estados.includes(siguiente) || !puedeCambiarEstado(presupuesto.estado as Estado, siguiente))) return res.status(400).json({ message: "La transición de estado no está permitida." });
    const nuevaFecha = req.body.fecha === undefined ? presupuesto.fecha : fecha(req.body.fecha, "La fecha");
    const nuevaVigencia = req.body.vigencia === undefined ? presupuesto.vigencia : fecha(req.body.vigencia, "La vigencia");
    if (nuevaVigencia < nuevaFecha) throw new Error("La vigencia no puede ser anterior a la fecha del presupuesto.");
    if (req.body.numero !== undefined) presupuesto.numero = texto(req.body.numero, "El número");
    if (req.body.cliente !== undefined) presupuesto.cliente = texto(req.body.cliente, "El cliente");
    if (req.body.finca !== undefined) presupuesto.finca = String(req.body.finca).trim();
    if (req.body.descripcion !== undefined) presupuesto.descripcion = texto(req.body.descripcion, "La descripción");
    if (req.body.observaciones !== undefined) presupuesto.observaciones = String(req.body.observaciones).trim();
    if (req.body.total !== undefined) presupuesto.total = importe(req.body.total);
    presupuesto.fecha = nuevaFecha; presupuesto.vigencia = nuevaVigencia;
    if (siguiente) presupuesto.estado = siguiente;
    await presupuesto.save();
    res.json(presupuesto);
  } catch (error: any) { res.status(400).json({ message: error.message ?? "No se pudo actualizar el presupuesto." }); }
};

export const eliminarPresupuesto = async (req: AuthRequest, res: Response) => {
  try {
    const presupuesto = await Presupuesto.findOne({ _id: req.params.id, userId: req.userId });
    if (!presupuesto) return res.status(404).json({ message: "Presupuesto no encontrado." });
    if (!["Borrador", "Rechazado"].includes(presupuesto.estado)) return res.status(400).json({ message: "Solo se pueden eliminar presupuestos en borrador o rechazados." });
    await presupuesto.deleteOne();
    res.json({ message: "Presupuesto eliminado." });
  } catch (error) { res.status(500).json({ message: "No se pudo eliminar el presupuesto." }); }
};
