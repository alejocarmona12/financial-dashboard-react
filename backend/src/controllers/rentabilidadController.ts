import { Router, Response } from "express";
import { protect, AuthRequest } from "../middleware/authMiddleware";
import { responderErrorGuardado } from "../utils/httpErrors";
import { DatosInvalidosError, fecha } from "../utils/validation";
import { calcularRentabilidad } from "../services/rentabilidadService";

// /api/rentabilidad?desde=AAAA-MM-DD&hasta=AAAA-MM-DD (hasta incluido). Solo el dueño.
const router = Router();
router.use(protect);

router.get("/", async (req: AuthRequest, res: Response) => {
  try {
    const anio = new Date().getUTCFullYear();
    const desde = req.query.desde ? fecha(req.query.desde, "Desde") : new Date(Date.UTC(anio, 0, 1));
    const hastaIncl = req.query.hasta ? fecha(req.query.hasta, "Hasta") : new Date(Date.UTC(anio, 11, 31));
    const hasta = new Date(hastaIncl.getTime() + 86400000);
    if (hasta <= desde) throw new DatosInvalidosError("La fecha «hasta» tiene que ser posterior a «desde».");
    res.json(await calcularRentabilidad(req.userId!, desde, hasta));
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo calcular la rentabilidad.");
  }
});

export default router;
