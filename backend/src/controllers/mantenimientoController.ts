import { Router, Response } from "express";
import { Types } from "mongoose";
import Mantenimiento, { TIPOS_MANTENIMIENTO } from "../Models/Mantenimiento";
import { Maquina, Persona } from "../Models/catalogos";
import { protect, AuthRequest } from "../middleware/authMiddleware";
import { responderErrorGuardado } from "../utils/httpErrors";
import { DatosInvalidosError, booleano, enlaceOpcional, fecha, importe, opcion, round2, texto, textoOpcional, validarIdParam } from "../utils/validation";
import { deleteSourceMovement, syncMantenimientoMovement } from "../services/financialMovementService";

// /api/mantenimientos — gastos de mantenimiento por máquina.
type Datos = Record<string, unknown>;

const id = (value: unknown, campo: string) => {
  if (value === undefined || value === null || value === "") throw new DatosInvalidosError(`${campo}: elegí una opción.`);
  if (!Types.ObjectId.isValid(String(value))) throw new DatosInvalidosError(`${campo}: el valor no es válido.`);
  return new Types.ObjectId(String(value));
};

const validar = async (body: Datos, userId: string, actual?: Datos) => {
  const d = { ...(actual ?? {}), ...body };
  const maquinaId = id(d.maquinaId, "Máquina");
  const maquina = await Maquina.findOne({ _id: maquinaId, userId }).lean<{ nombre: string; patente?: string }>();
  if (!maquina) throw new DatosInvalidosError("La máquina no existe.");
  const personas = [...new Set((Array.isArray(d.personas) ? (d.personas as unknown[]) : []).map((p) => String(id(p, "Persona"))))];
  if (personas.length && (await Persona.countDocuments({ _id: { $in: personas }, userId })) !== personas.length) throw new DatosInvalidosError("Alguna persona no existe.");
  const horas = d.horasUso === undefined || d.horasUso === null || d.horasUso === "" ? undefined : importe(d.horasUso, "Horas de uso", { mayorACero: false });
  return {
    datos: {
      fecha: fecha(d.fecha, "La fecha"),
      maquinaId,
      tipo: opcion(d.tipo, TIPOS_MANTENIMIENTO, "El tipo de mantenimiento"),
      descripcion: texto(d.descripcion, "Qué se hizo", { max: 500 }),
      horasUso: horas,
      proveedor: textoOpcional(d.proveedor, "El proveedor", { max: 120 }),
      comprobante: textoOpcional(d.comprobante, "El número de factura", { max: 60 }),
      importe: importe(d.importe, "Importe"),
      hasIVA: booleano(d.hasIVA),
      personas: personas.map((p) => new Types.ObjectId(p)),
      enlaceCorreo: enlaceOpcional(d.enlaceCorreo, "Link al correo"),
      observaciones: textoOpcional(d.observaciones, "Las observaciones"),
    },
    nombreMaquina: maquina.patente && !maquina.nombre.includes(maquina.patente) ? `${maquina.nombre} (${maquina.patente})` : maquina.nombre,
  };
};

// Registra (o actualiza) el gasto del mantenimiento en Finanzas.
// Se pasan los campos uno por uno: un documento de Mongoose no se puede copiar con "...".
const sincronizar = (m: InstanceType<typeof Mantenimiento>, maquina: string) =>
  syncMantenimientoMovement({
    _id: m._id,
    userId: m.userId,
    fecha: m.fecha,
    importe: m.importe,
    descripcion: m.descripcion,
    tipo: m.tipo,
    hasIVA: m.hasIVA,
    proveedor: m.proveedor,
    comprobante: m.comprobante,
    enlaceCorreo: m.enlaceCorreo,
    maquina,
  });

const router = Router();
router.use(protect);
router.param("id", validarIdParam);

router.get("/", async (req: AuthRequest, res: Response) => {
  try {
    const userId = new Types.ObjectId(req.userId);
    const q = req.query as Record<string, string | undefined>;
    const filtro: Datos = { userId };
    if (q.desde || q.hasta) filtro.fecha = { ...(q.desde ? { $gte: fecha(q.desde, "Desde") } : {}), ...(q.hasta ? { $lte: fecha(q.hasta, "Hasta") } : {}) };
    if (q.tipo) filtro.tipo = q.tipo;
    const todos = await Mantenimiento.find(filtro).sort({ fecha: -1, createdAt: -1 }).lean();
    // Resumen por máquina (sobre el período, sin filtrar por máquina).
    const porMaquina = new Map<string, { maquinaId: string; cantidad: number; total: number; ultimo?: Date; horasUso?: number }>();
    for (const m of todos) {
      const k = String(m.maquinaId);
      const f = porMaquina.get(k) ?? { maquinaId: k, cantidad: 0, total: 0 };
      f.cantidad += 1;
      f.total += m.importe;
      if (!f.ultimo || m.fecha > f.ultimo) { f.ultimo = m.fecha; if (m.horasUso !== undefined && m.horasUso !== null) f.horasUso = m.horasUso; }
      porMaquina.set(k, f);
    }
    const mantenimientos = q.maquinaId ? todos.filter((m) => String(m.maquinaId) === q.maquinaId) : todos;
    // El usuario de mantenimiento no ve totales de gasto (sí cada registro que carga).
    if (req.rol === "mantenimiento") {
      return res.json({
        mantenimientos,
        resumen: {
          cantidad: todos.length,
          total: null,
          porMaquina: [...porMaquina.values()].map(({ total: _t, ...f }) => ({ ...f, total: null })),
        },
      });
    }
    res.json({
      mantenimientos,
      resumen: {
        cantidad: todos.length,
        total: round2(todos.reduce((s, m) => s + m.importe, 0)),
        porMaquina: [...porMaquina.values()].map((f) => ({ ...f, total: round2(f.total) })).sort((a, b) => b.total - a.total),
      },
    });
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudieron obtener los mantenimientos.");
  }
});

router.post("/", async (req: AuthRequest, res: Response) => {
  try {
    const { datos, nombreMaquina } = await validar(req.body ?? {}, req.userId!);
    const m = await Mantenimiento.create({ ...datos, userId: req.userId });
    try {
      await sincronizar(m, nombreMaquina);
    } catch (error) {
      // Sin su gasto, el mantenimiento no se guarda (evita registros a medias).
      await Mantenimiento.deleteOne({ _id: m._id });
      throw error;
    }
    res.status(201).json(m);
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo guardar el mantenimiento.");
  }
});

router.put("/:id", async (req: AuthRequest, res: Response) => {
  try {
    const m = await Mantenimiento.findOne({ _id: req.params.id, userId: req.userId });
    if (!m) return res.status(404).json({ message: "No se encontró el mantenimiento." });
    const { datos, nombreMaquina } = await validar(req.body ?? {}, req.userId!, m.toObject() as Datos);
    m.set(datos);
    if (datos.horasUso === undefined) m.set("horasUso", undefined);
    await m.save();
    await sincronizar(m, nombreMaquina);
    res.json(m);
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo actualizar el mantenimiento.");
  }
});

router.delete("/:id", async (req: AuthRequest, res: Response) => {
  try {
    const m = await Mantenimiento.findOneAndDelete({ _id: req.params.id, userId: req.userId });
    if (!m) return res.status(404).json({ message: "No se encontró el mantenimiento." });
    await deleteSourceMovement("mantenimiento", m._id, m.userId);
    res.json({ message: "Mantenimiento eliminado." });
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo eliminar el mantenimiento.");
  }
});

export default router;
