import { AsyncLocalStorage } from "async_hooks";

// Datos de quién hace el pedido, disponibles en cualquier parte del código de esa petición
// (los usa el registro de "quién cargó / modificó" de cada documento).
export interface ContextoPedido {
  usuarioId: string;
  nombre: string;
}

export const contexto = new AsyncLocalStorage<ContextoPedido>();

export const usuarioActual = () => contexto.getStore();
