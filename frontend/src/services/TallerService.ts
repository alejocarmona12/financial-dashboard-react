import api from "./Api";
import type { ResumenTaller, TallerInput, TrabajoTaller } from "../types/Taller";

const limpiar = (p: Record<string, string | undefined>) => Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined && v !== ""));

export const listarTaller = async (filtros: { desde?: string; hasta?: string; estado?: string; tipo?: string; clienteId?: string } = {}) =>
  (await api.get<{ trabajos: TrabajoTaller[]; resumen: ResumenTaller }>("/taller", { params: limpiar(filtros) })).data;

export const proximoNumeroTaller = async () => (await api.get<{ numero: string }>("/taller/proximo-numero")).data.numero;

export const crearTaller = async (d: TallerInput) => (await api.post<TrabajoTaller>("/taller", d)).data;
export const actualizarTaller = async (id: string, d: Partial<TallerInput>) => (await api.put<TrabajoTaller>(`/taller/${id}`, d)).data;
export const eliminarTaller = async (id: string) => api.delete(`/taller/${id}`);
