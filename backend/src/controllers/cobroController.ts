import { Router, Response } from "express";
import multer from "multer";
import { Types } from "mongoose";
import Cobro from "../Models/Cobro";
import Factura from "../Models/Factura";
import Retencion from "../Models/Retencion";
import { protect, AuthRequest } from "../middleware/authMiddleware";
import { responderErrorGuardado } from "../utils/httpErrors";
import { DatosInvalidosError, fecha, round2, validarIdParam } from "../utils/validation";
import { analizarCertificados, aplicarCertificados } from "../services/certificadoRetencionService";
import { actualizarCheque, aplicacionesDe, cobroComoDatos, eliminarCobro, guardarCobro, obtenerPlazoCobro, vencimientoCobro } from "../services/cobroService";

// /api/cobros — órdenes de pago, facturas pendientes y retenciones (saldo a favor).
type Datos = Record<string, unknown>;
const router = Router();
router.use(protect);
router.param("id", validarIdParam);

const rangoFechas = (q: Record<string, string | undefined>, campo: string) =>
  q.desde || q.hasta
    ? { [campo]: { ...(q.desde ? { $gte: fecha(q.desde, "Desde") } : {}), ...(q.hasta ? { $lte: fecha(q.hasta, "Hasta") } : {}) } }
    : {};

// Certificados de retención en PDF: vista previa (no guarda) y aplicación de los cambios seguros.
const subirCertificados = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 60 },
  fileFilter: (_req, file, cb) => cb(null, /\.pdf$/i.test(file.originalname) || file.mimetype === "application/pdf"),
});
const certificadosDe = (req: AuthRequest) => {
  const archivos = Array.isArray(req.files) ? req.files : [];
  if (!archivos.length) throw new DatosInvalidosError("Elegí los certificados de retención en PDF.");
  return archivos.map((f) => ({ nombre: f.originalname, contenido: f.buffer }));
};

router.post("/certificados/analizar", subirCertificados.array("archivos", 60), async (req: AuthRequest, res: Response) => {
  try {
    res.json(await analizarCertificados(req.userId!, certificadosDe(req)));
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudieron leer los certificados.");
  }
});

router.post("/certificados/aplicar", subirCertificados.array("archivos", 60), async (req: AuthRequest, res: Response) => {
  try {
    res.json(await aplicarCertificados(req.userId!, certificadosDe(req)));
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudieron aplicar los certificados.");
  }
});

// Facturas con saldo por cobrar. "comprometido" incluye OP pendientes de acreditar (para no aplicar dos veces).
router.get("/facturas-pendientes", async (req: AuthRequest, res: Response) => {
  try {
    const userId = new Types.ObjectId(req.userId);
    const facturas = await Factura.find({ userId, estado: { $ne: "Cancelada" } }).sort({ fecha: 1 }).lean();
    const ids = facturas.map((f) => f._id);
    const cobros = await Cobro.find({ userId, estado: { $ne: "Cancelado" }, $or: [{ facturaId: { $in: ids } }, { "aplicaciones.facturaId": { $in: ids } }] }).lean();
    const cobrado = new Map<string, number>();
    const comprometido = new Map<string, number>();
    for (const c of cobros) {
      for (const a of aplicacionesDe(c)) {
        const k = String(a.facturaId);
        comprometido.set(k, (comprometido.get(k) ?? 0) + a.importe);
        if (c.estado === "Acreditado") cobrado.set(k, (cobrado.get(k) ?? 0) + a.importe);
      }
    }
    const incluirTodas = req.query.todas === "true";
    const plazo = await obtenerPlazoCobro(userId);
    res.json(
      facturas
        .map((f) => ({
          _id: f._id, numero: f.numero, fecha: f.fecha, cliente: f.cliente, ordenId: f.ordenId, total: f.total, estado: f.estado,
          cobrado: round2(cobrado.get(String(f._id)) ?? 0),
          comprometido: round2(comprometido.get(String(f._id)) ?? 0),
          saldo: round2(f.total - (comprometido.get(String(f._id)) ?? 0)),
          ...vencimientoCobro(f.fecha, plazo),
        }))
        .filter((f) => incluirTodas || f.saldo > 0.009)
    );
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudieron obtener las facturas pendientes.");
  }
});

// Retenciones sufridas: saldo a favor por impuesto.
router.get("/retenciones", async (req: AuthRequest, res: Response) => {
  try {
    const userId = new Types.ObjectId(req.userId);
    const q = req.query as Record<string, string | undefined>;
    const filtro: Datos = { userId, ...rangoFechas(q, "fecha") };
    if (q.tipo) filtro.tipo = q.tipo;
    const retenciones = await Retencion.find(filtro).sort({ fecha: -1 }).lean();
    const [cobros, facturas] = await Promise.all([
      Cobro.find({ userId, _id: { $in: retenciones.map((r) => r.cobroId) } }).select("numeroOrdenPago cliente").lean(),
      Factura.find({ userId, _id: { $in: retenciones.map((r) => r.facturaId).filter(Boolean) } }).select("numero").lean(),
    ]);
    const op = new Map(cobros.map((c) => [String(c._id), c]));
    const fac = new Map(facturas.map((f) => [String(f._id), f.numero]));
    const porTipo: Record<string, { tipo: string; total: number; cantidad: number }> = {};
    for (const r of retenciones) {
      porTipo[r.tipo] ??= { tipo: r.tipo, total: 0, cantidad: 0 };
      porTipo[r.tipo].total += r.importe;
      porTipo[r.tipo].cantidad += 1;
    }
    res.json({
      retenciones: retenciones.map((r) => ({
        ...r,
        numeroOrdenPago: op.get(String(r.cobroId))?.numeroOrdenPago ?? "",
        cliente: op.get(String(r.cobroId))?.cliente ?? "",
        facturaNumero: r.facturaId ? fac.get(String(r.facturaId)) ?? "" : "",
      })),
      resumen: {
        total: round2(retenciones.reduce((s, r) => s + r.importe, 0)),
        porTipo: Object.values(porTipo).map((t) => ({ ...t, total: round2(t.total) })),
      },
    });
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudieron obtener las retenciones.");
  }
});

router.get("/", async (req: AuthRequest, res: Response) => {
  try {
    const userId = new Types.ObjectId(req.userId);
    const q = req.query as Record<string, string | undefined>;
    const filtro: Datos = { userId, ...rangoFechas(q, "fecha") };
    if (q.estado) filtro.estado = q.estado;
    const cobros = await Cobro.find(filtro).sort({ fecha: -1, createdAt: -1 }).lean();
    const facturaIds = cobros.flatMap((c) => aplicacionesDe(c).map((a) => a.facturaId));
    const facturas = await Factura.find({ userId, _id: { $in: facturaIds } }).select("numero ordenId").lean();
    const fac = new Map(facturas.map((f) => [String(f._id), f]));
    const lista = cobros.map((c) => ({
      ...c,
      aplicaciones: aplicacionesDe(c).map((a) => ({ ...a, facturaNumero: fac.get(String(a.facturaId))?.numero ?? "" })),
    }));
    const activos = cobros.filter((c) => c.estado !== "Cancelado");
    const acreditados = activos.filter((c) => c.estado === "Acreditado");
    res.json({
      cobros: lista,
      resumen: {
        cantidad: activos.length,
        bruto: round2(activos.reduce((s, c) => s + c.importeBruto, 0)),
        descuentos: round2(activos.reduce((s, c) => s + c.totalDescuentos, 0)),
        acreditado: round2(acreditados.reduce((s, c) => s + c.netoCobrado, 0)),
        pendientesAcreditar: activos.filter((c) => c.estado === "Pendiente").length,
        netoPendiente: round2(activos.filter((c) => c.estado === "Pendiente").reduce((s, c) => s + c.netoCobrado, 0)),
      },
    });
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudieron obtener los cobros.");
  }
});

// Cheques recibidos (de todos los cobros), con su estado: en cartera, endosados, cambiados, depositados…
router.get("/cheques", async (req: AuthRequest, res: Response) => {
  try {
    const cobros = await Cobro.find({ userId: req.userId, medioPago: "Cheque", estado: { $ne: "Cancelado" } }).select("numeroOrdenPago cliente fecha cheques aplicaciones").lean();
    const facturas = await Factura.find({ userId: req.userId, _id: { $in: cobros.flatMap((c) => (c.aplicaciones ?? []).map((a) => a.facturaId)) } }).select("numero").lean();
    const numero = new Map(facturas.map((f) => [String(f._id), f.numero]));
    const cheques = cobros.flatMap((c) =>
      (c.cheques ?? []).map((ch) => ({ ...ch, cobroId: String(c._id), numeroOrdenPago: c.numeroOrdenPago, cliente: c.cliente, fechaCobro: c.fecha, facturas: (c.aplicaciones ?? []).map((a) => numero.get(String(a.facturaId)) ?? "") }))
    );
    res.json(cheques.sort((a, b) => new Date(a.fechaPago).getTime() - new Date(b.fechaPago).getTime()));
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudieron obtener los cheques.");
  }
});

router.put("/:id/cheques/:chequeId", async (req: AuthRequest, res: Response) => {
  try {
    if (!Types.ObjectId.isValid(String(req.params.chequeId))) return res.status(404).json({ message: "No se encontró el cheque." });
    const cobro = await actualizarCheque(req.userId!, String(req.params.id), String(req.params.chequeId), req.body ?? {});
    res.json(cobro);
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo actualizar el cheque.");
  }
});

router.get("/:id", async (req: AuthRequest, res: Response) => {
  try {
    const cobro = await Cobro.findOne({ _id: req.params.id, userId: req.userId }).lean();
    if (!cobro) return res.status(404).json({ message: "No se encontró el cobro." });
    res.json(await cobroComoDatos(cobro as never));
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo obtener el cobro.");
  }
});

router.post("/", async (req: AuthRequest, res: Response) => {
  try {
    res.status(201).json(await guardarCobro(req.userId!, req.body ?? {}));
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo guardar el cobro.");
  }
});

router.put("/:id", async (req: AuthRequest, res: Response) => {
  try {
    res.json(await guardarCobro(req.userId!, req.body ?? {}, String(req.params.id)));
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo actualizar el cobro.");
  }
});

router.delete("/:id", async (req: AuthRequest, res: Response) => {
  try {
    const cobro = await eliminarCobro(req.userId!, String(req.params.id));
    if (!cobro) return res.status(404).json({ message: "No se encontró el cobro." });
    res.json({ message: "Cobro eliminado." });
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo eliminar el cobro.");
  }
});

export default router;
