import api from "./Api";
import type { CatalogoId, Empresa } from "../types/Configuracion";

const base = "/configuracion";

export const listarCatalogo = async <T,>(catalogo: CatalogoId, soloActivos = false): Promise<T[]> =>
  (await api.get<T[]>(`${base}/${catalogo}`, { params: soloActivos ? { activos: true } : undefined })).data;

export const crearEnCatalogo = async <T,>(catalogo: CatalogoId, datos: Record<string, unknown>): Promise<T> =>
  (await api.post<T>(`${base}/${catalogo}`, datos)).data;

export const actualizarEnCatalogo = async <T,>(catalogo: CatalogoId, id: string, datos: Record<string, unknown>): Promise<T> =>
  (await api.put<T>(`${base}/${catalogo}/${id}`, datos)).data;

export const eliminarDeCatalogo = async (catalogo: CatalogoId, id: string) =>
  api.delete(`${base}/${catalogo}/${id}`);

export const obtenerEmpresa = async (): Promise<Empresa> => (await api.get<Empresa>(`${base}/empresa`)).data;

export const guardarEmpresa = async (datos: Empresa): Promise<Empresa> => (await api.put<Empresa>(`${base}/empresa`, datos)).data;

/** Clave para comparar nombres sin importar mayúsculas, acentos ni espacios (igual que el servidor). */
export const claveDe = (...partes: unknown[]) =>
  partes
    .map((parte) => String(parte ?? ""))
    .join(" ")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
