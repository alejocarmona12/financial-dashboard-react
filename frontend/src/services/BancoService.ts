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

// Pagos del banco cruzados con las facturas de compra.
export type EstadoPagoFactura = "conFactura" | "propuesta" | "proveedor" | "sinFactura";
type Total = { cantidad: number; importe: number };
export interface PagosYFacturas {
  anio: number;
  resumen: {
    pagos: number;
    importe: number;
    conFactura: Total;
    propuestas: Total;
    aProveedor: Total;
    sinFactura: Total;
    alertas: Total;
    umbrales: { dias: number; monto: number };
    entreCuentasPropias: Total;
    proveedoresConFaltante: number;
    faltanteProveedores: number;
  };
  proveedores: Array<{ cuit: string; nombre: string; referencia: string; pagado: number; pagos: number; facturado: number; facturas: number; diferencia: number; conocido: boolean }>;
  pagos: Array<{
    _id: string; fecha: string; concepto: string; categoria: string; importe: number; estado: EstadoPagoFactura;
    alerta: boolean; dias: number; motivo: string; destino: string;
    proveedor: { cuit: string; nombre: string } | null;
    factura: { _id: string; fecha: string; tipo: string; numero: string; total: number } | null;
  }>;
}
export const obtenerPagosYFacturas = async (anio: number, umbrales?: { dias: number; monto: number }) =>
  (await api.get<PagosYFacturas>("/banco/pagos-facturas", { params: { anio, ...umbrales } })).data;

// Palabras del concepto de las transferencias y gastos por destino.
export type TipoRegla = "destino" | "proveedor" | "sinFactura";
export interface ReglaConcepto { _id: string; palabra: string; tipo: TipoRegla; destino: string; proveedorCuit: string; proveedorNombre: string; nota: string }
export type ReglaInput = Omit<ReglaConcepto, "_id" | "proveedorNombre">;
export const listarReglas = async () => (await api.get<ReglaConcepto[]>("/banco/reglas")).data;
export const crearRegla = async (d: ReglaInput) => (await api.post<ReglaConcepto>("/banco/reglas", d)).data;
export const actualizarRegla = async (id: string, d: ReglaInput) => (await api.put<ReglaConcepto>(`/banco/reglas/${id}`, d)).data;
export const borrarRegla = async (id: string) => api.delete(`/banco/reglas/${id}`);

export interface GastosPorDestino {
  anio: number;
  destinos: Array<{ destino: string; transferencias: number; pagos: number; combustible: number; cargas: number; total: number; porMes: number[] }>;
  sinAsignar: Array<{ palabra: string; pagos: number; importe: number; ejemplo: string }>;
  sinTexto: { pagos: number; importe: number };
}
export const obtenerGastosPorDestino = async (anio: number) => (await api.get<GastosPorDestino>("/banco/gastos-destino", { params: { anio } })).data;
