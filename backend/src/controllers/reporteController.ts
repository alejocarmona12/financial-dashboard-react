import { Router, Response } from "express";
import { protect, AuthRequest } from "../middleware/authMiddleware";
import { responderErrorGuardado } from "../utils/httpErrors";
import { DatosInvalidosError } from "../utils/validation";
import { libroContador } from "../services/reportesService";

// /api/reportes — archivos de Excel para el contador.
const router = Router();
router.use(protect);

// GET /contador?anio=2025[&mes=3]
router.get("/contador", async (req: AuthRequest, res: Response) => {
  try {
    const anio = Number(req.query.anio ?? new Date().getFullYear());
    if (!Number.isInteger(anio) || anio < 2000 || anio > 2100) throw new DatosInvalidosError("El año no es válido.");
    const mes = req.query.mes === undefined || req.query.mes === "" ? undefined : Number(req.query.mes);
    if (mes !== undefined && (!Number.isInteger(mes) || mes < 1 || mes > 12)) throw new DatosInvalidosError("El mes no es válido.");
    const { archivo, nombreArchivo } = await libroContador(req.userId!, anio, mes);
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="${nombreArchivo}"`);
    res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");
    res.send(archivo);
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo generar el Excel.");
  }
});

export default router;
