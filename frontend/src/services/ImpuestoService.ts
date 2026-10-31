import api from "./Api";
import type { BienInput, ConfiguracionImpuestos, DatosGanancias, PosicionIva, ResultadoGanancias } from "../types/Impuestos";

export const obtenerPosicionIva = async (anio: number) => (await api.get<PosicionIva>("/impuestos/iva", { params: { anio } })).data;

export const guardarConfiguracionImpuestos = async (d: { ivaPeriodoInicio: string; ivaSaldoTecnicoInicial: number | ""; ivaSaldoLibreInicial: number | ""; iibbAlicuota: number | ""; observaciones: string }) =>
  (await api.put<ConfiguracionImpuestos>("/impuestos/configuracion", d)).data;

// ── Ganancias ──

export const obtenerGanancias = async (anio: number) => (await api.get<ResultadoGanancias>("/impuestos/ganancias", { params: { anio } })).data;
export const obtenerDatosGanancias = async (anio: number) => (await api.get<DatosGanancias | null>(`/impuestos/ganancias/${anio}/datos`)).data;
export const guardarDatosGanancias = async (anio: number, d: unknown) => (await api.put<DatosGanancias>(`/impuestos/ganancias/${anio}`, d)).data;
export const crearBien = async (d: BienInput) => (await api.post("/impuestos/bienes", d)).data;
export const actualizarBien = async (id: string, d: BienInput) => (await api.put(`/impuestos/bienes/${id}`, d)).data;
export const eliminarBien = async (id: string) => api.delete(`/impuestos/bienes/${id}`);
