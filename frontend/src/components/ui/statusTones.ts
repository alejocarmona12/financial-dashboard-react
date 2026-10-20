// Un único mapa de estados para órdenes, facturas, cobros y presupuestos.
// Siempre se muestra punto + texto: el color nunca es la única señal.
export type StatusTone = "success" | "info" | "warning" | "danger" | "neutral" | "cancelled";

const TONES: Record<string, StatusTone> = {
  borrador: "neutral",
  enviado: "info",
  facturada: "info",
  emitida: "info",
  "pendiente de acreditación": "info",
  registrado: "info",
  pendiente: "warning",
  parcial: "warning",
  "acreditado parcial": "warning",
  "con diferencia": "danger",
  aceptado: "success",
  cobrada: "success",
  pagada: "success",
  acreditado: "success",
  conciliado: "success",
  recibido: "success",
  rechazado: "danger",
  vencido: "danger",
  observado: "danger",
  cancelada: "cancelled",
  cancelado: "cancelled",
  anulado: "cancelled",
};

export const statusTone = (status: string): StatusTone => TONES[status.trim().toLowerCase()] ?? "neutral";
