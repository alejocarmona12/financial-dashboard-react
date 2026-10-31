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

// ── Reportes ──
/** Descarga el Excel para el contador (año completo o un mes). */
export const descargarLibroContador = async (anio: number, mes?: number) => {
  const respuesta = await api.get<Blob>("/reportes/contador", { params: { anio, ...(mes ? { mes } : {}) }, responseType: "blob" });
  const nombre = /filename="([^"]+)"/.exec(String(respuesta.headers["content-disposition"] ?? ""))?.[1] ?? `Ledesma_contador_${anio}${mes ? `-${String(mes).padStart(2, "0")}` : ""}.xlsx`;
  const url = URL.createObjectURL(respuesta.data);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return nombre;
};
