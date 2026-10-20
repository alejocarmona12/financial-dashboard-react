import api from "./Api";
import type { PlanImportacion, ResultadoImportacion } from "../types/Importacion";

const enviar = (archivo: File, confirmar: boolean) => {
  const datos = new FormData();
  datos.append("archivo", archivo);
  return api.post<{ plan: PlanImportacion; resultado?: ResultadoImportacion }>("/importacion/planilla", datos, {
    params: confirmar ? { confirmar: true } : undefined,
  });
};

/** Lee la planilla y devuelve la vista previa. No guarda nada. */
export const analizarPlanilla = async (archivo: File) => (await enviar(archivo, false)).data.plan;

/** Vuelve a analizar en el servidor y crea lo que corresponde. */
export const importarPlanilla = async (archivo: File) => (await enviar(archivo, true)).data;
