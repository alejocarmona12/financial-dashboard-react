import { Router, Response } from "express";
import multer from "multer";
import { Types } from "mongoose";
import type { AuthRequest } from "../middleware/authMiddleware";
import MovimientoBancario, { CATEGORIAS_MOVIMIENTO } from "../Models/MovimientoBancario";
import { responderErrorGuardado } from "../utils/httpErrors";
import { DatosInvalidosError } from "../utils/validation";
import { analizarResumen, crearCargasDesdeBanco, importarResumen, resumenBanco } from "../services/resumenBancoService";
import { ajustarTodasLasCargasAlBanco } from "../services/combustibleService";
import { pagosYFacturas, UMBRALES_PREDETERMINADOS } from "../services/pagosFacturasService";
import { borrarRegla, gastosPorDestino, guardarRegla, listarReglas } from "../services/reglasConceptoService";

// /api/banco — resúmenes del banco: vista previa, importación, movimientos y pendientes.
const router = Router();

const subir = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => cb(null, /\.pdf$/i.test(file.originalname) || file.mimetype === "application/pdf"),
});

const archivoPdf = (req: AuthRequest) => {
  if (!req.file) throw new DatosInvalidosError("Elegí el resumen del banco en PDF.");
  return req.file;
};

const anioDe = (valor: unknown) => {
  const anio = Number(valor ?? new Date().getUTCFullYear());
  if (!Number.isInteger(anio) || anio < 2000 || anio > 2100) throw new DatosInvalidosError("Año inválido.");
  return anio;
};

router.post("/analizar", subir.single("archivo"), async (req: AuthRequest, res: Response) => {
  try {
    res.json(await analizarResumen(req.userId!, archivoPdf(req).buffer));
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo leer el resumen.");
  }
});

router.post("/importar", subir.single("archivo"), async (req: AuthRequest, res: Response) => {
  try {
    const archivo = archivoPdf(req);
    res.json(await importarResumen(req.userId!, archivo.buffer, archivo.originalname));
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo importar el resumen.");
  }
});

router.get("/resumen", async (req: AuthRequest, res: Response) => {
  try {
    res.json(await resumenBanco(req.userId!, anioDe(req.query.anio)));
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo obtener el resumen del banco.");
  }
});

router.get("/movimientos", async (req: AuthRequest, res: Response) => {
  try {
    const q = req.query as Record<string, string | undefined>;
    const filtro: Record<string, unknown> = { userId: new Types.ObjectId(req.userId) };
    const anio = anioDe(q.anio);
    const mes = q.mes ? Number(q.mes) : undefined;
    if (mes !== undefined && (!Number.isInteger(mes) || mes < 1 || mes > 12)) throw new DatosInvalidosError("Mes inválido.");
    filtro.fecha = mes ? { $gte: new Date(Date.UTC(anio, mes - 1, 1)), $lt: new Date(Date.UTC(anio, mes, 1)) } : { $gte: new Date(Date.UTC(anio, 0, 1)), $lt: new Date(Date.UTC(anio + 1, 0, 1)) };
    if (q.categoria) {
      if (!(CATEGORIAS_MOVIMIENTO as readonly string[]).includes(q.categoria)) throw new DatosInvalidosError("Categoría inválida.");
      filtro.categoria = q.categoria;
    }
    const movimientos = await MovimientoBancario.find(filtro).sort({ fecha: -1, createdAt: -1 }).limit(2000).lean();
    res.json(movimientos);
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudieron obtener los movimientos.");
  }
});

router.post("/combustible", async (req: AuthRequest, res: Response) => {
  try {
    const ids = Array.isArray(req.body?.movimientoIds) ? (req.body.movimientoIds as unknown[]).map(String) : [];
    if (!ids.length) throw new DatosInvalidosError("Elegí al menos un pago de combustible.");
    res.json(await crearCargasDesdeBanco(req.userId!, ids));
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudieron crear las cargas.");
  }
});

// Ajusta las cargas de combustible que salieron del banco para que sumen exactamente lo pagado
// (corrige diferencias de redondeo de los litros). Se puede repetir sin efecto.
// ¿Cada pago tiene su factura? Pagos del banco cruzados con las compras (solo lectura).
router.get("/pagos-facturas", async (req: AuthRequest, res: Response) => {
  try {
    const numero = (v: unknown, def: number, max: number) => {
      const n = Number(v);
      return v === undefined || v === "" || !Number.isFinite(n) || n < 0 ? def : Math.min(n, max);
    };
    const umbrales = { dias: numero(req.query.dias, UMBRALES_PREDETERMINADOS.dias, 365), monto: numero(req.query.monto, UMBRALES_PREDETERMINADOS.monto, 1e9) };
    res.json(await pagosYFacturas(req.userId!, anioDe(req.query.anio), umbrales));
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudieron cruzar los pagos con las facturas.");
  }
});

// Palabras del concepto de las transferencias y a qué corresponden (editables).
router.get("/reglas", async (req: AuthRequest, res: Response) => {
  try {
    res.json(await listarReglas(req.userId!));
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudieron leer las palabras.");
  }
});
router.post("/reglas", async (req: AuthRequest, res: Response) => {
  try {
    res.status(201).json(await guardarRegla(req.userId!, req.body ?? {}));
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo guardar la palabra.");
  }
});
router.put("/reglas/:reglaId", async (req: AuthRequest, res: Response) => {
  try {
    if (!Types.ObjectId.isValid(String(req.params.reglaId))) throw new DatosInvalidosError("Palabra inválida.");
    res.json(await guardarRegla(req.userId!, req.body ?? {}, String(req.params.reglaId)));
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo guardar la palabra.");
  }
});
router.delete("/reglas/:reglaId", async (req: AuthRequest, res: Response) => {
  try {
    if (!Types.ObjectId.isValid(String(req.params.reglaId))) throw new DatosInvalidosError("Palabra inválida.");
    await borrarRegla(req.userId!, String(req.params.reglaId));
    res.json({ message: "Palabra eliminada." });
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo eliminar la palabra.");
  }
});
router.get("/gastos-destino", async (req: AuthRequest, res: Response) => {
  try {
    res.json(await gastosPorDestino(req.userId!, anioDe(req.query.anio)));
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudieron calcular los gastos por destino.");
  }
});

router.post("/combustible/ajustar", async (req: AuthRequest, res: Response) => {
  try {
    res.json(await ajustarTodasLasCargasAlBanco(req.userId!));
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudieron ajustar las cargas.");
  }
});

export default router;
