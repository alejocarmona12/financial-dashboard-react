import api from "./Api";
import type { Orden } from "../types/Orden";
import type { ExpedienteOC } from "../types/OrdenWorkflow";

// ==============================
// OBTENER TODAS LAS ÓRDENES
// ==============================

export const obtenerOrdenes = async (): Promise<Orden[]> => {
  const response = await api.get("/ordenes");

  return response.data;
};

// ==============================
// CREAR ORDEN
// ==============================

export const crearOrden = async (
  orden: Orden
): Promise<Orden> => {
  const formData = new FormData();

  formData.append("numero", orden.numero);
  formData.append("cliente", orden.cliente);
  formData.append("finca", orden.finca ?? "");
  formData.append("fecha", orden.fecha);
  formData.append("estado", orden.estado);
  formData.append("total", orden.total.toString());
  formData.append("descripcion", orden.descripcion);
  formData.append("enlaceCorreo", orden.enlaceCorreo ?? "");

  if (orden.fechaCobro) {
    formData.append("fechaCobro", orden.fechaCobro);
  }

  // PDF de la Orden de Compra
  if (orden.archivo instanceof File) {
    formData.append("archivo", orden.archivo);
  }

  // Si al crear la orden también se carga una factura
  if (orden.factura instanceof File) {
    formData.append("factura", orden.factura);
  }

  const response = await api.post("/ordenes", formData);

  return response.data.orden;
};

// ==============================
// ACTUALIZAR ORDEN
// ==============================

export const actualizarOrden = async (
  id: string,
  orden: Orden
): Promise<Orden> => {
  const formData = new FormData();

  formData.append("numero", orden.numero);
  formData.append("cliente", orden.cliente);
  formData.append("finca", orden.finca ?? "");
  formData.append("fecha", orden.fecha);
  formData.append("estado", orden.estado);
  formData.append("total", orden.total.toString());
  formData.append("descripcion", orden.descripcion);
  formData.append("enlaceCorreo", orden.enlaceCorreo ?? "");

  if (orden.fechaCobro) {
    formData.append("fechaCobro", orden.fechaCobro);
  }

  // Solo actualizar el PDF de la Orden de Compra
  if (orden.archivo instanceof File) {
    formData.append("archivo", orden.archivo);
  }

  // IMPORTANTE:
  // La factura NO se envía desde aquí.
  // Se sube mediante subirFactura().

  const response = await api.put(
    `/ordenes/${id}`,
    formData
  );

  return response.data.orden;
};

// ==============================
// ELIMINAR ORDEN
// ==============================

export const eliminarOrden = async (
  id: string
): Promise<void> => {
  await api.delete(`/ordenes/${id}`);
};

// ==============================
// SUBIR FACTURA
// ==============================

export const subirFactura = async (
  id: string,
  archivo: File,
  fecha: string
) => {
  const formData = new FormData();

  formData.append("factura", archivo);
  formData.append("fechaFactura", fecha);

  const response = await api.put(
    `/ordenes/${id}/factura`,
    formData
  );

  return response.data;
};

export const obtenerExpediente = async (id: string): Promise<ExpedienteOC> =>
  (await api.get(`/ordenes/${id}/expediente`)).data;

export const crearTrabajo = async (id: string, data: Record<string, unknown>) =>
  (await api.post(`/ordenes/${id}/trabajos`, data)).data;

export const eliminarTrabajo = async (id: string, trabajoId: string) =>
  api.delete(`/ordenes/${id}/trabajos/${trabajoId}`);

export const crearFacturaOC = async (id: string, data: { numero: string; fecha: string }) =>
  (await api.post(`/ordenes/${id}/facturas`, data)).data;

export const crearCobroOC = async (id: string, data: Record<string, unknown>) =>
  (await api.post(`/ordenes/${id}/cobros`, data)).data;

export const actualizarCobroOC = async (id: string, cobroId: string, data: Record<string, unknown>) =>
  (await api.put(`/ordenes/${id}/cobros/${cobroId}`, data)).data;

export const eliminarCobroOC = async (id: string, cobroId: string) =>
  api.delete(`/ordenes/${id}/cobros/${cobroId}`);

export const crearRetencionOC = async (id: string, cobroId: string, data: Record<string, unknown>) =>
  (await api.post(`/ordenes/${id}/cobros/${cobroId}/retenciones`, data)).data;

export const eliminarRetencionOC = async (id: string, cobroId: string, retencionId: string) =>
  api.delete(`/ordenes/${id}/cobros/${cobroId}/retenciones/${retencionId}`);

// ==============================
// VER PDF DE UNA ORDEN (OC o factura)
// Se descarga con el token de sesión, porque los archivos ya no son públicos.
// ==============================

export const abrirDocumentoOrden = async (
  id: string,
  tipo: "archivo" | "factura"
): Promise<void> => {
  // La pestaña se abre antes de la descarga para que el navegador no la bloquee.
  const ventana = window.open("", "_blank");

  try {
    const response = await api.get(`/ordenes/${id}/documentos/${tipo}`, {
      responseType: "blob",
    });
    const url = URL.createObjectURL(response.data as Blob);

    if (ventana) {
      ventana.location.href = url;
    } else {
      window.location.assign(url);
    }

    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) {
    ventana?.close();
    throw error;
  }
};
