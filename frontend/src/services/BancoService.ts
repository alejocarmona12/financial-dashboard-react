import api from "./Api";
import type { AnalisisResumen, CategoriaMovimiento, MovimientoBancario, ResultadoImportacion, ResumenBanco } from "../types/Banco";

const conArchivo = (archivo: File) => {
  const datos = new FormData();
  datos.append("archivo", archivo);
  return datos;
};

/** Lee el PDF del banco y devuelve la vista previa. No guarda nada. */
export const analizarResumenBanco = async (archivo: File) => (await api.post<AnalisisResumen>("/banco/analizar", conArchivo(archivo))).data;

/** Guarda los movimientos nuevos del resumen (los repetidos se ignoran). */
export const importarResumenBanco = async (archivo: File) => (await api.post<ResultadoImportacion>("/banco/importar", conArchivo(archivo))).data;

export const obtenerResumenBanco = async (anio: number) => (await api.get<ResumenBanco>("/banco/resumen", { params: { anio } })).data;

export const listarMovimientosBanco = async (anio: number, filtros: { mes?: number; categoria?: CategoriaMovimiento | "" } = {}) =>
  (await api.get<MovimientoBancario[]>("/banco/movimientos", { params: { anio, ...(filtros.mes ? { mes: filtros.mes } : {}), ...(filtros.categoria ? { categoria: filtros.categoria } : {}) } })).data;

/** Crea las cargas de combustible propuestas para los pagos elegidos. */
export const crearCargasDesdeBanco = async (movimientoIds: string[]) => (await api.post<{ pagos: number; creadas: number }>("/banco/combustible", { movimientoIds })).data;
