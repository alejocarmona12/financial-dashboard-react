import api from "./Api";
import type { EstadoPresupuesto, Presupuesto, PresupuestoInput } from "../types/Presupuesto";

export const obtenerPresupuestos = async (params?: { q?: string; estado?: EstadoPresupuesto }) =>
  (await api.get<Presupuesto[]>("/presupuestos", { params })).data;

export const obtenerPresupuesto = async (id: string) =>
  (await api.get<Presupuesto>(`/presupuestos/${id}`)).data;

export const crearPresupuesto = async (input: PresupuestoInput) =>
  (await api.post<Presupuesto>("/presupuestos", input)).data;

export const actualizarPresupuesto = async (id: string, input: Partial<PresupuestoInput> & { estado?: EstadoPresupuesto }) =>
  (await api.put<Presupuesto>(`/presupuestos/${id}`, input)).data;

export const eliminarPresupuesto = async (id: string) => api.delete(`/presupuestos/${id}`);
