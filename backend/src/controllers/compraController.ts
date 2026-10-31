import { Router, Response } from "express";
import multer from "multer";
import { Types } from "mongoose";
import Compra from "../Models/Compra";
import ComprobanteEmitido from "../Models/ComprobanteEmitido";
import Factura from "../Models/Factura";
import Proveedor from "../Models/Proveedor";
import { protect, AuthRequest } from "../middleware/authMiddleware";
import { responderErrorGuardado } from "../utils/httpErrors";
import { DatosInvalidosError, fecha, round2, validarIdParam } from "../utils/validation";
import { leerXlsx } from "../utils/xlsx";
import { asegurarProveedor, existeCompra, importesFiscales, validarClasificacion, validarCompraManual } from "../services/compraService";
import { analizarArca, ejecutarArca, estadoImportacionArca } from "../services/importacionArcaService";

// /api/compras — compras (comprobantes recibidos), proveedores, ventas según ARCA e importación.
// Son registros fiscales para IVA y Ganancias: no generan movimientos de dinero en Finanzas.
type Datos = Record<string, unknown>;

const subir = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => cb(null, /\.xlsx$/i.test(file.originalname)),
});

const escaparRegex = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const filtroPeriodo = (q: Record<string, string | undefined>) => {
  if (!q.desde && !q.hasta) return {};
  const rango: Datos = {};
  if (q.desde) rango.$gte = fecha(q.desde, "Desde");
  if (q.hasta) {
    const h = fecha(q.hasta, "Hasta");
    h.setUTCHours(23, 59, 59, 999);
    rango.$lte = h;
  }
  return { fecha: rango };
};

type Fiscal = Parameters<typeof importesFiscales>[0];
const totalizar = (docs: Fiscal[]) => {
  const t = { cantidad: docs.length, netoGravado: 0, noGravado: 0, exento: 0, totalIva: 0, creditoFiscal: 0, otrosTributos: 0, otrosConceptos: 0, percepcionIva: 0, percepcionIibb: 0, sinClasificar: 0, total: 0 };
  for (const d of docs) {
    const f = importesFiscales(d);
    for (const k of Object.keys(f) as Array<keyof typeof f>) t[k] += f[k];
  }
  for (const k of Object.keys(t) as Array<keyof typeof t>) if (k !== "cantidad") t[k] = round2(t[k]);
  return t;
};

const router = Router();
router.use(protect);
router.param("id", validarIdParam);

router.get("/", async (req: AuthRequest, res: Response) => {
  try {
    const q = req.query as Record<string, string | undefined>;
    const filtro: Datos = { userId: new Types.ObjectId(req.userId), ...filtroPeriodo(q) };
    if (q.letra) filtro.letra = q.letra;
    if (q.destino) filtro.destino = q.destino;
    if (q.proveedorId && Types.ObjectId.isValid(q.proveedorId)) filtro.proveedorId = new Types.ObjectId(q.proveedorId);
    if (q.q?.trim()) {
      const r = new RegExp(escaparRegex(q.q.trim()), "i");
      filtro.$or = [{ proveedorNombre: r }, { proveedorCuit: r }, { descripcion: r }];
    }
    const compras = await Compra.find(filtro).sort({ fecha: -1, createdAt: -1 }).lean();
    res.json({ compras, totales: totalizar(compras) });
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudieron cargar las compras.");
  }
});

// Años con comprobantes (compras, ventas de ARCA o facturas), más el año en curso: para separar por año.
router.get("/anios", async (req: AuthRequest, res: Response) => {
  try {
    const userId = new Types.ObjectId(req.userId);
    const anios = async (modelo: { aggregate: typeof Compra.aggregate }) =>
      (await modelo.aggregate<{ _id: number }>([{ $match: { userId } }, { $group: { _id: { $year: "$fecha" } } }])).map((a) => a._id);
    const todos = new Set<number>([new Date().getFullYear()]);
    for (const lista of await Promise.all([anios(Compra), anios(ComprobanteEmitido as never), anios(Factura as never)])) lista.forEach((a) => a && todos.add(a));
    res.json([...todos].sort((a, b) => a - b));
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudieron cargar los años.");
  }
});

// Última importación de ARCA (para recordar la descarga mensual).
router.get("/estado-arca", async (req: AuthRequest, res: Response) => {
  try {
    res.json(await estadoImportacionArca(req.userId!));
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo consultar la última importación.");
  }
});

router.get("/proveedores", async (req: AuthRequest, res: Response) => {
  try {
    const userId = new Types.ObjectId(req.userId);
    const [proveedores, resumen] = await Promise.all([
      Proveedor.find({ userId }).sort({ razonSocial: 1 }).lean(),
      Compra.aggregate<{ _id: Types.ObjectId; cantidad: number; total: number; ultima: Date }>([
        { $match: { userId, proveedorId: { $exists: true } } },
        { $group: { _id: "$proveedorId", cantidad: { $sum: 1 }, total: { $sum: { $cond: ["$notaCredito", { $multiply: ["$total", -1] }, "$total"] } }, ultima: { $max: "$fecha" } } },
      ]),
    ]);
    const porId = new Map(resumen.map((r) => [String(r._id), r]));
    res.json(proveedores.map((p) => {
      const r = porId.get(String(p._id));
      return { ...p, cantidad: r?.cantidad ?? 0, total: round2(r?.total ?? 0), ultima: r?.ultima ?? null };
    }));
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudieron cargar los proveedores.");
  }
});

router.get("/emitidos", async (req: AuthRequest, res: Response) => {
  try {
    const q = req.query as Record<string, string | undefined>;
    const filtro: Datos = { userId: new Types.ObjectId(req.userId), ...filtroPeriodo(q) };
    if (q.q?.trim()) {
      const r = new RegExp(escaparRegex(q.q.trim()), "i");
      filtro.$or = [{ clienteNombre: r }, { clienteCuit: r }];
    }
    const comprobantes = await ComprobanteEmitido.find(filtro).sort({ fecha: -1, numero: -1 }).populate("facturaId", "numero").lean();
    const t = totalizar(comprobantes);
    res.json({
      comprobantes,
      totales: { cantidad: t.cantidad, netoGravado: t.netoGravado, noGravado: t.noGravado, exento: t.exento, debitoFiscal: t.totalIva, otrosTributos: t.otrosTributos, total: t.total },
    });
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudieron cargar los comprobantes emitidos.");
  }
});

router.delete("/emitidos/:id", async (req: AuthRequest, res: Response) => {
  try {
    const borrado = await ComprobanteEmitido.findOneAndDelete({ _id: req.params.id, userId: req.userId });
    if (!borrado) return res.status(404).json({ message: "Comprobante no encontrado." });
    res.json({ message: "Comprobante eliminado." });
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo eliminar el comprobante.");
  }
});

router.post("/importar-arca", subir.single("archivo"), async (req: AuthRequest, res: Response) => {
  try {
    if (!req.file) throw new DatosInvalidosError("Elegí el Excel de \"Mis Comprobantes\" (.xlsx, hasta 5 MB).");
    let hojas;
    try {
      hojas = leerXlsx(req.file.buffer);
    } catch (error) {
      throw error instanceof DatosInvalidosError ? error : new DatosInvalidosError("No se pudo leer el archivo. Descargalo de nuevo desde ARCA como Excel.");
    }
    const plan = await analizarArca(hojas, req.userId!);
    if (req.query.confirmar !== "true") return res.json({ plan });
    const resultado = await ejecutarArca(plan, req.userId!);
    res.status(201).json({ plan, resultado });
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo procesar el archivo de ARCA.", "Algún comprobante ya estaba cargado. Volvé a analizar el archivo.");
  }
});

router.post("/", async (req: AuthRequest, res: Response) => {
  try {
    const datos = await validarCompraManual(req.body ?? {}, req.userId!);
    const permitirRepetido = datos.sinNumero && (req.body?.permitirRepetido === true || req.body?.permitirRepetido === "true");
    if (!permitirRepetido && (await existeCompra(req.userId!, datos)))
      return res.status(409).json({
        codigo: datos.sinNumero ? "TICKET_REPETIDO" : "COMPROBANTE_REPETIDO",
        message: datos.sinNumero
          ? `Ya hay un ticket de ${datos.proveedorNombre} por el mismo total en esa fecha. Si es otro ticket igual, confirmalo.`
          : "Ese comprobante ya está cargado (mismo proveedor, tipo, punto de venta y número).",
      });
    const proveedorId = await asegurarProveedor(req.userId!, datos.proveedorCuit, datos.proveedorNombre);
    const compra = await Compra.create({ ...datos, userId: req.userId, proveedorId, origen: "manual" });
    res.status(201).json(compra);
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo guardar la compra.", "Ese comprobante ya está cargado.");
  }
});

router.put("/:id", async (req: AuthRequest, res: Response) => {
  try {
    const compra = await Compra.findOne({ _id: req.params.id, userId: req.userId });
    if (!compra) return res.status(404).json({ message: "Compra no encontrada." });
    const actual = compra.toObject() as unknown as Datos;
    if (compra.origen === "arca") {
      // Lo fiscal viene de ARCA y no se edita: solo la clasificación.
      const datos = await validarClasificacion(req.body ?? {}, actual, req.userId!);
      compra.set(datos);
      if (!datos.maquinaId) compra.set("maquinaId", undefined);
    } else {
      const datos = await validarCompraManual(req.body ?? {}, req.userId!, actual);
      const permitirRepetido = datos.sinNumero && (req.body?.permitirRepetido === true || req.body?.permitirRepetido === "true");
      if (!permitirRepetido && (await existeCompra(req.userId!, datos, String(compra._id)))) throw new DatosInvalidosError("Ese comprobante ya está cargado.");
      const proveedorId = await asegurarProveedor(req.userId!, datos.proveedorCuit, datos.proveedorNombre);
      compra.set({ ...datos, proveedorId });
      if (!datos.maquinaId) compra.set("maquinaId", undefined);
    }
    await compra.save();
    res.json(compra);
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo actualizar la compra.", "Ese comprobante ya está cargado.");
  }
});

router.delete("/:id", async (req: AuthRequest, res: Response) => {
  try {
    const borrada = await Compra.findOneAndDelete({ _id: req.params.id, userId: req.userId });
    if (!borrada) return res.status(404).json({ message: "Compra no encontrada." });
    res.json({ message: "Compra eliminada." });
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo eliminar la compra.");
  }
});

export default router;
