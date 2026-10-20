import axios from "axios";

/** Devuelve el mensaje que envía el servidor o uno genérico si no hay. */
export const getErrorMessage = (error: unknown, fallback: string): string => {
  if (axios.isAxiosError(error)) {
    const message = (error.response?.data as { message?: unknown } | undefined)?.message;
    if (typeof message === "string" && message.trim()) return message;
    if (!error.response) return "No se pudo conectar con el servidor. Revisá tu conexión.";
  }
  return fallback;
};
