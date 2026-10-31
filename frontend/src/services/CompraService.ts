import api from "./Api";
import type { Compra, CompraInput, ComprobanteEmitido, EstadoArca, PlanArca, Proveedor, TotalesCompras, TotalesEmitidos } from "../types/Compra";

const limpiar = (p: Record<string, string | undefined>) => Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined && v !== ""));

export interface FiltrosCompras { desde?: string; hasta?: string; q?: string; letra?: string; destino?: string; proveedorId?: string }

export const listarCompras = async (filtros: FiltrosCompras = {}) =>
  (await api.get<{ compras: Compra[]; totales: TotalesCompras }>("/compras", { params: limpiar({ ...filtros }) })).data;

export const listarProveedores = async () => (await api.get<Proveedor[]>("/compras/proveedores")).data;

export const listarEmitidos = async (filtros: { desde?: string; hasta?: string; q?: string } = {}) =>
  (await api.get<{ comprobantes: ComprobanteEmitido[]; totales: TotalesEmitidos }>("/compras/emitidos", { params: limpiar(filtros) })).data;

export const crearCompra = async (d: CompraInput | Record<string, unknown>) => (await api.post<Compra>("/compras", d)).data;
export const actualizarCompra = async (id: string, d: Partial<CompraInput>) => (await api.put<Compra>(`/compras/${id}`, d)).data;
export const eliminarCompra = async (id: string) => api.delete(`/compras/${id}`);
export const eliminarEmitido = async (id: string) => api.delete(`/compras/emitidos/${id}`);

const enviarArca = (archivo: File, confirmar: boolean) => {
  const datos = new FormData();
  datos.append("archivo", archivo);
  return api.post<{ plan: PlanArca; resultado?: { creados: number; proveedoresCreados: number } }>("/compras/importar-arca", datos, {
    params: confirmar ? { confirmar: true } : undefined,
  });
};

/** Lee el Excel de ARCA y devuelve la vista previa. No guarda nada. */
export const analizarArca = async (archivo: File) => (await enviarArca(archivo, false)).data.plan;
/** Vuelve a analizar en el servidor y guarda solo lo nuevo. */
export const importarArca = async (archivo: File) => (await enviarArca(archivo, true)).data;

/** Años con comprobantes cargados, más el año en curso. */
export const listarAnios = async () => (await api.get<number[]>("/compras/anios")).data;

/** Cuándo se importó de ARCA por última vez. */
export const obtenerEstadoArca = async () => (await api.get<EstadoArca>("/compras/estado-arca")).data;
