import { Router, Response } from "express";
import type { AuthRequest } from "../middleware/authMiddleware";
import { responderErrorGuardado } from "../utils/httpErrors";
import { AsistenteNoConfiguradoError, responder, type MensajeChat } from "../services/asistenteService";

// /api/asistente — chat con IA. Disponible para todos los roles: cada uno solo consulta lo que ya puede ver.
const router = Router();

router.get("/estado", (_req, res: Response) => {
  res.json({ disponible: Boolean(process.env.ANTHROPIC_API_KEY) });
});

router.post("/", async (req: AuthRequest, res: Response) => {
  try {
    const mensajes = Array.isArray(req.body?.mensajes) ? (req.body.mensajes as MensajeChat[]) : [];
    res.json(await responder({ usuarioId: req.authUserId!, rol: req.rol!, nombre: req.nombreUsuario ?? "", autorizacion: String(req.headers.authorization ?? ""), mensajes }));
  } catch (error) {
    if (error instanceof AsistenteNoConfiguradoError) return res.status(503).json({ message: error.message });
    responderErrorGuardado(res, error, "El asistente no pudo responder en este momento.");
  }
});

export default router;
