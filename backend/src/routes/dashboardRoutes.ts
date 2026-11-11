import { Router, Response } from "express";
import { protect, AuthRequest } from "../middleware/authMiddleware";
import { resumenFiscal } from "../services/tableroService";
import { cajaBanco } from "../services/resumenBancoService";
import { Types } from "mongoose";
import Compra from "../Models/Compra";
import MovimientoBancario from "../Models/MovimientoBancario";
import { FILTRO_PERCEPCIONES_SIN_CLASIFICAR } from "../services/compraService";
import { responderErrorGuardado } from "../utils/httpErrors";
import { DatosInvalidosError } from "../utils/validation";
import {
  obtenerDetalleFinanciero,
  obtenerResumenDashboard,
} from "../controllers/dashboardController";

const router = Router();

router.use(protect);

router.get("/financial-breakdown", obtenerDetalleFinanciero);

// GET /fiscal?anio=2026[&mes=8] — ventas y compras de ARCA, IVA, Ganancias y rentabilidad.
router.get("/fiscal", async (req: AuthRequest, res: Response) => {
  try {
    const anio = Number(req.query.anio ?? new Date().getFullYear());
    if (!Number.isInteger(anio) || anio < 2000 || anio > 2100) throw new DatosInvalidosError("El año no es válido.");
    const mes = req.query.mes ? Number(req.query.mes) : undefined;
    if (mes !== undefined && (!Number.isInteger(mes) || mes < 1 || mes > 12)) throw new DatosInvalidosError("El mes no es válido.");
    res.json(await resumenFiscal(req.userId!, anio, mes));
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo cargar el resumen fiscal.");
  }
});
// GET /caja?anio=2026[&mes=8] — caja real según los resúmenes del banco importados.
router.get("/caja", async (req: AuthRequest, res: Response) => {
  try {
    const anio = Number(req.query.anio ?? new Date().getFullYear());
    if (!Number.isInteger(anio) || anio < 2000 || anio > 2100) throw new DatosInvalidosError("El año no es válido.");
    const mes = req.query.mes ? Number(req.query.mes) : undefined;
    if (mes !== undefined && (!Number.isInteger(mes) || mes < 1 || mes > 12)) throw new DatosInvalidosError("El mes no es válido.");
    res.json(await cajaBanco(req.userId!, anio, mes));
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo cargar la caja del banco.");
  }
});
// GET /contadores — números chicos del menú: lo que está pendiente de revisar (año en curso).
router.get("/contadores", async (req: AuthRequest, res: Response) => {
  try {
    const userId = new Types.ObjectId(req.userId);
    const anio = new Date().getUTCFullYear();
    const rango = { $gte: new Date(Date.UTC(anio, 0, 1)), $lt: new Date(Date.UTC(anio + 1, 0, 1)) };
    const [cobrosSinOrden, percepcionesSinClasificar] = await Promise.all([
      MovimientoBancario.countDocuments({ userId, categoria: "cobro", cobroId: { $exists: false }, fecha: rango }),
      Compra.countDocuments({ userId, fecha: rango, ...FILTRO_PERCEPCIONES_SIN_CLASIFICAR }),
    ]);
    res.json({ cobros: cobrosSinOrden, compras: percepcionesSinClasificar });
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudieron obtener los pendientes.");
  }
});
router.get("/", obtenerResumenDashboard);

export default router;
