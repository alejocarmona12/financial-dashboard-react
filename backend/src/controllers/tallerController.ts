import { Router, Response } from "express";
import { Types } from "mongoose";
import TrabajoTaller, { CONCEPTOS_ITEM, ESTADOS_TALLER, TIPOS_TALLER } from "../Models/TrabajoTaller";
import Orden from "../Models/Orden";
import Factura from "../Models/Factura";
import Presupuesto from "../Models/Presupuesto";
import { Cliente, Persona } from "../Models/catalogos";
import { protect, AuthRequest } from "../middleware/authMiddleware";
import { responderErrorGuardado } from "../utils/httpErrors";
import { DatosInvalidosError, enlaceOpcional, fecha, importe, opcion, round2, texto, textoOpcional, validarIdParam } from "../utils/validation";

// /api/taller — trabajos de taller (separados de los partes de campo).
type Datos = Record<string, unknown>;
const ALICUOTAS = [0, 10.5, 21, 27];

const idOpcional = (value: unknown, campo: string) => {
  if (value === undefined || value === null || value === "") return undefined;
  if (!Types.ObjectId.isValid(String(value))) throw new DatosInvalidosError(`${campo}: el valor no es válido.`);
  return new Types.ObjectId(String(value));
};

/** Próximo número correlativo: T-0001, T-0002… */
const proximoNumero = async (userId: string) => {
  const ultimos = await TrabajoTaller.find({ userId, numero: /^T-\d+$/ }).select("numero").lean<Array<{ numero: string }>>();
  const max = ultimos.reduce((m, t) => Math.max(m, Number(t.numero.slice(2))), 0);
  return `T-${String(max + 1).padStart(4, "0")}`;
};

const validar = async (body: Datos, userId: string, actual?: Datos) => {
  const d = { ...(actual ?? {}), ...body };

  // Cliente del catálogo (o texto, para clientes ocasionales).
  const clienteId = idOpcional(d.clienteId, "El cliente");
  let cliente = textoOpcional(d.cliente, "El cliente", { max: 150 });
  if (clienteId) {
    const c = await Cliente.findOne({ _id: clienteId, userId }).lean<{ nombre: string }>();
    if (!c) throw new DatosInvalidosError("El cliente no existe.");
    cliente = c.nombre;
  }
  if (!cliente) throw new DatosInvalidosError("Cliente: elegí uno de la lista o escribí el nombre.");

  // Ítems: mano de obra y materiales.
  const itemsRaw = Array.isArray(d.items) ? (d.items as Datos[]) : [];
  if (!itemsRaw.length) throw new DatosInvalidosError("Agregá al menos un ítem (mano de obra o material).");
  const items = itemsRaw.map((it, i) => {
    const cantidad = importe(it.cantidad, `Ítem ${i + 1}: cantidad`);
    const precioUnitario = importe(it.precioUnitario, `Ítem ${i + 1}: precio`, { mayorACero: false });
    return {
      concepto: opcion(it.concepto ?? "Mano de obra", CONCEPTOS_ITEM, `Ítem ${i + 1}: concepto`),
      descripcion: texto(it.descripcion, `Ítem ${i + 1}: descripción`, { max: 200 }),
      cantidad,
      unidad: textoOpcional(it.unidad, `Ítem ${i + 1}: unidad`, { max: 20 }),
      precioUnitario,
      subtotal: round2(cantidad * precioUnitario),
    };
  });
  const manoDeObra = round2(items.filter((i) => i.concepto === "Mano de obra").reduce((s, i) => s + i.subtotal, 0));
  const materiales = round2(items.filter((i) => i.concepto === "Material").reduce((s, i) => s + i.subtotal, 0));
  const neto = round2(manoDeObra + materiales);
  if (neto <= 0) throw new DatosInvalidosError("El total del trabajo tiene que ser mayor a cero.");

  // La alícuota la elige el usuario; no se asume ninguna.
  if (d.alicuotaIva === undefined || d.alicuotaIva === null || d.alicuotaIva === "") throw new DatosInvalidosError("Alícuota de IVA: elegí una opción.");
  const alicuotaIva = Number(d.alicuotaIva);
  if (!ALICUOTAS.includes(alicuotaIva)) throw new DatosInvalidosError("Alícuota de IVA: elegí una de las opciones.");
  const iva = round2((neto * alicuotaIva) / 100);

  // Personal: solo quién lo hizo.
  const personas = [...new Set((Array.isArray(d.personas) ? (d.personas as unknown[]) : []).map((p) => String(idOpcional(p, "La persona"))))].filter((p) => p !== "undefined");
  if (personas.length && (await Persona.countDocuments({ _id: { $in: personas }, userId })) !== personas.length) throw new DatosInvalidosError("Alguna persona no existe.");

  // Vínculos opcionales.
  const presupuestoId = idOpcional(d.presupuestoId, "El presupuesto");
  const ordenId = idOpcional(d.ordenId, "La orden de compra");
  const facturaId = idOpcional(d.facturaId, "La factura");
  if (presupuestoId && !(await Presupuesto.exists({ _id: presupuestoId, userId }))) throw new DatosInvalidosError("El presupuesto no existe.");
  if (ordenId && !(await Orden.exists({ _id: ordenId, userId }))) throw new DatosInvalidosError("La orden de compra no existe.");
  if (facturaId && !(await Factura.exists({ _id: facturaId, userId }))) throw new DatosInvalidosError("La factura no existe.");

  // Con factura queda Facturado; si se quita la factura vuelve a Terminado.
  let estado = opcion(d.estado ?? "En curso", ESTADOS_TALLER, "El estado");
  if (facturaId && estado !== "Cancelado") estado = "Facturado";
  if (!facturaId && estado === "Facturado") estado = "Terminado";

  return {
    fecha: fecha(d.fecha, "La fecha"),
    clienteId, cliente,
    tipo: opcion(d.tipo, TIPOS_TALLER, "El tipo de trabajo"),
    descripcion: texto(d.descripcion, "La descripción", { max: 1000 }),
    equipo: textoOpcional(d.equipo, "El equipo", { max: 150 }),
    items, manoDeObra, materiales, neto, alicuotaIva, iva, total: round2(neto + iva),
    personas: personas.map((p) => new Types.ObjectId(p)),
    estado, presupuestoId, ordenId, facturaId,
    enlaceCorreo: enlaceOpcional(d.enlaceCorreo, "Link al correo"),
    observaciones: textoOpcional(d.observaciones, "Las observaciones"),
  };
};

const router = Router();
router.use(protect);
router.param("id", validarIdParam);

router.get("/", async (req: AuthRequest, res: Response) => {
  try {
    const q = req.query as Record<string, string | undefined>;
    const filtro: Datos = { userId: new Types.ObjectId(req.userId) };
    if (q.desde || q.hasta) filtro.fecha = { ...(q.desde ? { $gte: fecha(q.desde, "Desde") } : {}), ...(q.hasta ? { $lte: fecha(q.hasta, "Hasta") } : {}) };
    if (q.estado) filtro.estado = q.estado;
    if (q.tipo) filtro.tipo = q.tipo;
    if (q.clienteId) filtro.clienteId = idOpcional(q.clienteId, "El cliente");
    const trabajos = await TrabajoTaller.find(filtro).sort({ fecha: -1, numero: -1 }).lean();
    const activos = trabajos.filter((t) => t.estado !== "Cancelado");
    const sinFacturar = activos.filter((t) => t.estado !== "Facturado");
    res.json({
      trabajos,
      resumen: {
        cantidad: activos.length,
        enCurso: activos.filter((t) => t.estado === "En curso").length,
        neto: round2(activos.reduce((s, t) => s + t.neto, 0)),
        manoDeObra: round2(activos.reduce((s, t) => s + t.manoDeObra, 0)),
        materiales: round2(activos.reduce((s, t) => s + t.materiales, 0)),
        sinFacturar: sinFacturar.length,
        netoSinFacturar: round2(sinFacturar.reduce((s, t) => s + t.neto, 0)),
      },
    });
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudieron obtener los trabajos de taller.");
  }
});

router.get("/proximo-numero", async (req: AuthRequest, res: Response) => {
  try {
    res.json({ numero: await proximoNumero(req.userId!) });
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo calcular el número.");
  }
});

router.post("/", async (req: AuthRequest, res: Response) => {
  try {
    const datos = await validar(req.body ?? {}, req.userId!);
    const numero = textoOpcional(req.body?.numero, "El número", { max: 30 }) || (await proximoNumero(req.userId!));
    res.status(201).json(await TrabajoTaller.create({ ...datos, numero, userId: req.userId }));
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo guardar el trabajo.");
  }
});

router.put("/:id", async (req: AuthRequest, res: Response) => {
  try {
    const trabajo = await TrabajoTaller.findOne({ _id: req.params.id, userId: req.userId });
    if (!trabajo) return res.status(404).json({ message: "No se encontró el trabajo." });
    const datos = await validar(req.body ?? {}, req.userId!, trabajo.toObject() as Datos);
    trabajo.set(datos);
    if (req.body?.numero) trabajo.numero = texto(req.body.numero, "El número", { max: 30 });
    for (const campo of ["clienteId", "presupuestoId", "ordenId", "facturaId"] as const) if (!datos[campo]) trabajo.set(campo, undefined);
    res.json(await trabajo.save());
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo actualizar el trabajo.");
  }
});

router.delete("/:id", async (req: AuthRequest, res: Response) => {
  try {
    const trabajo = await TrabajoTaller.findOneAndDelete({ _id: req.params.id, userId: req.userId });
    if (!trabajo) return res.status(404).json({ message: "No se encontró el trabajo." });
    res.json({ message: "Trabajo eliminado." });
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo eliminar el trabajo.");
  }
});

export default router;
