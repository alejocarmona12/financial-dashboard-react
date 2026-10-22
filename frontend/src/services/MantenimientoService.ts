import api from "./Api";
import type { Mantenimiento, MantenimientoInput, ResumenMantenimiento } from "../types/Mantenimiento";

const limpiar = (p: Record<string, string | undefined>) => Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined && v !== ""));

export const listarMantenimientos = async (filtros: { desde?: string; hasta?: string; maquinaId?: string; tipo?: string } = {}) =>
  (await api.get<{ mantenimientos: Mantenimiento[]; resumen: ResumenMantenimiento }>("/mantenimientos", { params: limpiar(filtros) })).data;

export const crearMantenimiento = async (d: MantenimientoInput) => (await api.post<Mantenimiento>("/mantenimientos", d)).data;
export const actualizarMantenimiento = async (id: string, d: MantenimientoInput) => (await api.put<Mantenimiento>(`/mantenimientos/${id}`, d)).data;
export const eliminarMantenimiento = async (id: string) => api.delete(`/mantenimientos/${id}`);
