import { Router, Response } from "express";
import type { AuthRequest } from "../middleware/authMiddleware";
import { responderErrorGuardado } from "../utils/httpErrors";
import { AsistenteNoConfiguradoError, registroAsistente, responder, type MensajeChat } from "../services/asistenteService";
import { permitir, PERMISOS } from "../middleware/permisos";

// /api/asistente — chat con IA. Disponible para todos los roles: cada uno solo consulta lo que ya puede ver.
const router = Router();

router.get("/estado", (_req, res: Response) => {
  res.json({ disponible: Boolean(process.env.ANTHROPIC_API_KEY) });
});

router.post("/", async (req: AuthRequest, res: Response) => {
  try {
    const mensajes = Array.isArray(req.body?.mensajes) ? (req.body.mensajes as MensajeChat[]) : [];
    res.json(await responder({ usuarioId: req.authUserId!, empresaId: req.userId!, rol: req.rol!, nombre: req.nombreUsuario ?? "", autorizacion: String(req.headers.authorization ?? ""), mensajes }));
  } catch (error) {
    if (error instanceof AsistenteNoConfiguradoError) return res.status(503).json({ message: error.message });
    // Los errores propios (tiempo, pasos, IA caída) se muestran tal cual; nunca queda "pensando".
    if (error instanceof Error && error.name === "Error") return res.status(502).json({ message: error.message });
    responderErrorGuardado(res, error, "El asistente no pudo responder en este momento.");
  }
});

// Registro de consultas (solo el dueño): pregunta, consultas usadas, tokens, respuesta y errores.
router.get("/registro", permitir(PERMISOS.usuarios), async (req: AuthRequest, res: Response) => {
  try {
    res.json(await registroAsistente(req.userId!));
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo leer el registro del asistente.");
  }
});

export default router;
