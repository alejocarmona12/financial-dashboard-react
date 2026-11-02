import api from "./Api";
import type { ChequeListado, Cobro, CobroInput, EstadoCheque, FacturaInput, FacturaPendiente, ResumenCobros, RetencionListado } from "../types/Cobro";

const limpiar = (params: Record<string, string | undefined>) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== ""));

export const listarCobros = async (filtros: { desde?: string; hasta?: string; estado?: string } = {}) =>
  (await api.get<{ cobros: Cobro[]; resumen: ResumenCobros }>("/cobros", { params: limpiar(filtros) })).data;

export const obtenerCobro = async (id: string) => (await api.get<Cobro>(`/cobros/${id}`)).data;

export const listarFacturasPendientes = async (todas = false) =>
  (await api.get<FacturaPendiente[]>("/cobros/facturas-pendientes", { params: todas ? { todas: true } : undefined })).data;

export const listarRetenciones = async (filtros: { desde?: string; hasta?: string } = {}) =>
  (await api.get<{ retenciones: RetencionListado[]; resumen: { total: number; porTipo: Array<{ tipo: string; total: number; cantidad: number }> } }>("/cobros/retenciones", { params: limpiar(filtros) })).data;

const payloadCobro = (d: CobroInput) => {
  const aplicaciones = d.aplicaciones.filter((a) => a.importe !== "" && Number(a.importe) > 0);
  return {
    ...d,
    importeBruto: Math.round(aplicaciones.reduce((s, a) => s + Number(a.importe), 0) * 100) / 100,
    aplicaciones,
    retenciones: d.retenciones.filter((r) => r.importe !== "" && Number(r.importe) > 0),
    fechaAcreditacion: d.estado === "Acreditado" ? d.fechaAcreditacion : "",
    cuentaId: d.medioPago === "Transferencia" ? d.cuentaId : "",
    cheques: d.medioPago === "Cheque" ? d.cheques : [],
  };
};

export const crearCobro = async (d: CobroInput) => (await api.post<Cobro>("/cobros", payloadCobro(d))).data;
export const actualizarCobro = async (id: string, d: CobroInput) => (await api.put<Cobro>(`/cobros/${id}`, payloadCobro(d))).data;
export const eliminarCobro = async (id: string) => api.delete(`/cobros/${id}`);

const payloadFactura = (d: FacturaInput) => ({
  ...d,
  total: d.neto === "" || d.iva === "" ? "" : Math.round((Number(d.neto) + Number(d.iva)) * 100) / 100,
});

export const crearFactura = async (d: FacturaInput) => (await api.post("/facturas", payloadFactura(d))).data;
export const actualizarFactura = async (id: string, d: FacturaInput) => (await api.put(`/facturas/${id}`, payloadFactura(d))).data;
export const eliminarFactura = async (id: string) => api.delete(`/facturas/${id}`);

export const listarCheques = async () => (await api.get<ChequeListado[]>("/cobros/cheques")).data;

/** Cambia el estado de un cheque: endosado, cambiado en financiera, depositado, rechazado o en cartera. */
export const actualizarCheque = async (cobroId: string, chequeId: string, datos: { estado: EstadoCheque; fechaEstado?: string; destino?: string; importeRecibido?: number | ""; observaciones?: string }) =>
  (await api.put(`/cobros/${cobroId}/cheques/${chequeId}`, datos)).data;
