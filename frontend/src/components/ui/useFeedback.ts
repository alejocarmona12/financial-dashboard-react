import { useContext } from "react";
import { FeedbackContext, type FeedbackApi } from "./feedbackContext";

/**
 * Avisos y confirmaciones de la aplicación. Reemplaza alert(), confirm()
 * y SweetAlert con un estilo único.
 *
 *   const { notify, confirm } = useFeedback();
 *   if (await confirm({ title: "¿Eliminar la orden?", tone: "danger" })) { … }
 *   notify({ type: "success", title: "Orden guardada" });
 */
export const useFeedback = (): FeedbackApi => {
  const context = useContext(FeedbackContext);
  if (!context) throw new Error("useFeedback debe usarse dentro de <FeedbackProvider>.");
  return context;
};
