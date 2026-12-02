import api from "./Api";

export interface MensajeAsistente {
  role: "user" | "assistant";
  content: string;
  borradores?: BorradorAsistente[];
}
export interface BorradorAsistente {
  tipo: string;
  titulo: string;
  pantalla: string;
  resumen: string;
  datos: Record<string, unknown>;
}

export const estadoAsistente = async () => (await api.get<{ disponible: boolean }>("/asistente/estado")).data;

export const preguntarAsistente = async (mensajes: MensajeAsistente[]) =>
  (await api.post<{ respuesta: string; borradores: BorradorAsistente[]; consultadas: string[] }>(
    "/asistente",
    { mensajes: mensajes.map(({ role, content }) => ({ role, content })) },
    { timeout: 170_000 } // el servidor corta a los 150 s; nunca queda "pensando" para siempre
  )).data;

export interface ConsultaRegistrada {
  _id: string;
  createdAt: string;
  usuarioNombre: string;
  rol: string;
  modelo: string;
  pregunta: string;
  pasos: Array<{ herramienta: string; parametros: unknown; ok: boolean; ms: number }>;
  tokensEntrada: number;
  tokensSalida: number;
  respuesta: string;
  borradores: number;
  error: string;
  ms: number;
}
export const registroAsistente = async () => (await api.get<ConsultaRegistrada[]>("/asistente/registro")).data;

/** Abre el asistente desde cualquier pantalla, opcionalmente con una pregunta. */
export const EVENTO_ABRIR_ASISTENTE = "abrir-asistente";
export const abrirAsistente = (pregunta?: string) => window.dispatchEvent(new CustomEvent(EVENTO_ABRIR_ASISTENTE, { detail: pregunta }));

export interface Novedades {
  desde: string;
  banco: { cantidad: number; entradas: number; salidas: number; hasta: string | null; cobros: Array<{ fecha: string; concepto: string; importe: number }> };
  cobros: Array<{ numero: string; cliente: string; neto: number; fecha: string }>;
  compras: { cantidad: number; total: number };
  cargasCombustible: number;
  mantenimientos: number;
}
export const obtenerNovedades = async (desde: string) => (await api.get<Novedades>("/dashboard/novedades", { params: { desde } })).data;
