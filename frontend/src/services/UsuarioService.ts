import api from "./Api";
import type { Rol } from "../utils/permisos";

export interface Usuario {
  _id: string;
  name: string;
  email: string;
  rol: Rol;
  activo: boolean;
  debeCambiarPassword: boolean;
  esDueño: boolean;
}

export const listarUsuarios = async () => (await api.get<Usuario[]>("/usuarios")).data;
export const crearUsuario = async (d: { name: string; email: string; rol: Rol; password: string }) => (await api.post<Usuario>("/usuarios", d)).data;
export const actualizarUsuario = async (id: string, d: Partial<{ name: string; rol: Rol; activo: boolean }>) => (await api.put<Usuario>(`/usuarios/${id}`, d)).data;
export const restablecerPassword = async (id: string, password: string) => (await api.post(`/usuarios/${id}/restablecer`, { password })).data;
