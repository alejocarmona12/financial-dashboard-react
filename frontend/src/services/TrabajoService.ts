import api from "./Api";
import type { FiltrosTrabajos, ResumenTrabajos, Tarifa, Trabajo, TrabajoInput } from "../types/Trabajo";

const base = "/trabajos";

const limpiar = (filtros: FiltrosTrabajos) =>
  Object.fromEntries(Object.entries(filtros).filter(([, valor]) => valor !== undefined && valor !== ""));

export const listarTrabajos = async (filtros: FiltrosTrabajos = {}) =>
  (await api.get<{ trabajos: Trabajo[]; resumen: ResumenTrabajos }>(base, { params: limpiar(filtros) })).data;

const payload = (datos: TrabajoInput) => ({ ...datos, equipo: datos.equipo.map((personaId) => ({ personaId })) });

export const crearTrabajo = async (datos: TrabajoInput) => (await api.post<Trabajo>(base, payload(datos))).data;

export const actualizarTrabajo = async (id: string, datos: TrabajoInput) => (await api.put<Trabajo>(`${base}/${id}`, payload(datos))).data;

export const eliminarTrabajo = async (id: string) => api.delete(`${base}/${id}`);

/** Precio y pago de la labor vigentes a la fecha. Null si no hay precio para esa fecha. */
export const obtenerTarifa = async (laborId: string, fecha: string) =>
  (await api.get<Tarifa | null>(`${base}/tarifa`, { params: { laborId, fecha } })).data;
