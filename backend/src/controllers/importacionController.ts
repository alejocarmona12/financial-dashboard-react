import { Router, Response } from "express";
import multer from "multer";
import { protect, AuthRequest } from "../middleware/authMiddleware";
import { leerXlsx } from "../utils/xlsx";
import { analizarPlanilla, ejecutarPlan } from "../services/importacionService";
import { DatosInvalidosError } from "../utils/validation";
import { responderErrorGuardado } from "../utils/httpErrors";

// /api/importacion — importar la planilla de control de OC.
// POST /planilla?confirmar=true  (multipart, campo "archivo")
// Sin confirmar: solo analiza y devuelve la vista previa. Confirmando: vuelve a analizar y crea.
const subir = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => cb(null, /\.xlsx$/i.test(file.originalname)),
});

const router = Router();
router.use(protect);

router.post("/planilla", subir.single("archivo"), async (req: AuthRequest, res: Response) => {
  try {
    if (!req.file) throw new DatosInvalidosError("Elegí un archivo de Excel (.xlsx) de hasta 5 MB.");
    let hojas;
    try {
      hojas = leerXlsx(req.file.buffer);
    } catch (error) {
      throw error instanceof DatosInvalidosError ? error : new DatosInvalidosError("No se pudo leer el archivo. Guardalo como .xlsx y probá de nuevo.");
    }
    let plan;
    try {
      plan = await analizarPlanilla(hojas, req.userId!);
    } catch (error) {
      if (error instanceof Error && !(error as { name?: string }).name?.includes("Mongo")) throw new DatosInvalidosError(error.message);
      throw error;
    }
    if (req.query.confirmar !== "true") return res.json({ plan });
    const resultado = await ejecutarPlan(plan, req.userId!);
    res.status(201).json({ plan, resultado });
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo procesar la planilla.");
  }
});

export default router;
