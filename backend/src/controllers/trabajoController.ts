import { Router, Response } from "express";
import { Types } from "mongoose";
import DetalleOrdenCompra from "../Models/DetalleOrdenCompra";
import Orden from "../Models/Orden";
import { Finca, Maquina, Persona, TipoLabor } from "../Models/catalogos";
import { protect, AuthRequest } from "../middleware/authMiddleware";
import { responderErrorGuardado } from "../utils/httpErrors";
import { DatosInvalidosError, fecha, importe, textoOpcional, validarIdParam } from "../utils/validation";
import { calcularImportes, calcularPagoEquipo, tarifaVigente } from "../services/trabajoService";
import { recalcularOrden } from "../services/trabajoService";

// /api/trabajos — partes de trabajo diarios, con o sin orden de compra.
type Datos = Record<string, unknown>;

const id = (value: unknown, campo: string) => {
  if (value === undefined || value === null || value === "") throw new DatosInvalidosError(`${campo}: elegí una opción.`);
  if (!Types.ObjectId.isValid(String(value))) throw new DatosInvalidosError(`${campo}: el valor no es válido.`);
  return new Types.ObjectId(String(value));
};

const opcionalId = (value: unknown, campo: string) => (value === undefined || value === null || value === "" ? undefined : id(value, campo));

const mismoId = (a: unknown, b: unknown) => String(a ?? "") === String(b ?? "");

/** Valida y arma el trabajo completo a partir de los datos y, al editar, del registro guardado. */
const armarTrabajo = async (body: Datos, userId: string, actual?: Datos) => {
  const datos = { ...(actual ?? {}), ...body };

  const fechaTrabajo = fecha(datos.fecha, "La fecha");
  const fincaId = id(datos.fincaId, "La finca");
  const laborId = id(datos.laborId, "La labor");
  const cantidadPlantas = importe(datos.cantidadPlantas, "Cantidad de plantas");
  if (!Number.isInteger(cantidadPlantas)) throw new DatosInvalidosError("Cantidad de plantas: ingresá un número entero.");
  const maquinaId = opcionalId(datos.maquinaId, "La máquina");
  const ordenId = opcionalId(datos.ordenId, "La orden de compra");

  const personaIdsRaw = Array.isArray(datos.equipo)
    ? (datos.equipo as unknown[]).map((m) => (m && typeof m === "object" ? (m as Datos).personaId : m))
    : [];
  const personaIds = [...new Set(personaIdsRaw.map((p) => String(id(p, "La persona"))))];

  const [finca, labor, maquinaOk, personasOk, ordenOk] = await Promise.all([
    Finca.findOne({ _id: fincaId, userId }).lean<{ clienteId?: Types.ObjectId; nombre: string }>(),
    TipoLabor.findOne({ _id: laborId, userId }).lean<Datos & { nombre: string; alicuotaIva: number; precioUnitario: number }>(),
    maquinaId ? Maquina.exists({ _id: maquinaId, userId }) : Promise.resolve(true),
    personaIds.length ? Persona.countDocuments({ _id: { $in: personaIds }, userId }) : Promise.resolve(0),
    ordenId ? Orden.exists({ _id: ordenId, userId }) : Promise.resolve(true),
  ]);
  if (!finca) throw new DatosInvalidosError("La finca no existe.");
  if (!labor) throw new DatosInvalidosError("La labor no existe.");
  if (!maquinaOk) throw new DatosInvalidosError("La máquina no existe.");
  if (personasOk !== personaIds.length) throw new DatosInvalidosError("Alguna persona del equipo no existe.");
  if (!ordenOk) throw new DatosInvalidosError("La orden de compra no existe.");

  // La tarifa se toma de la labor vigente a la fecha. Al editar sin cambiar labor ni fecha
  // se conserva la tarifa guardada, para que un cambio de precio posterior no altere el trabajo.
  const mismaTarifa = actual && mismoId(actual.laborId, laborId) && actual.fecha && new Date(actual.fecha as Date).getTime() === fechaTrabajo.getTime();
  let precioUnitario: number;
  let pagoPorPlanta: number | null;
  let alicuotaIva: number;
  if (mismaTarifa) {
    precioUnitario = Number(actual!.precioUnitario);
    pagoPorPlanta = (actual!.pagoPorPlanta as number | null) ?? null;
    alicuotaIva = Number(actual!.alicuotaIva);
  } else {
    const tarifa = tarifaVigente(labor as never, fechaTrabajo);
    if (!tarifa) throw new DatosInvalidosError(`La labor "${labor.nombre}" no tiene precio vigente para esa fecha.`);
    precioUnitario = tarifa.precioUnitario;
    pagoPorPlanta = tarifa.pagoPorPlanta;
    alicuotaIva = Number(labor.alicuotaIva);
  }

  return {
    fecha: fechaTrabajo,
    clienteId: finca.clienteId,
    fincaId,
    laborId,
    maquinaId,
    ordenId,
    tipoTrabajo: labor.nombre,
    cantidadPlantas,
    precioUnitario,
    alicuotaIva,
    ...calcularImportes(cantidadPlantas, precioUnitario, alicuotaIva),
    pagoPorPlanta,
    ...calcularPagoEquipo(cantidadPlantas, pagoPorPlanta, personaIds),
    observaciones: textoOpcional(datos.observaciones, "Las observaciones"),
  };
};

const router = Router();
router.use(protect);
router.param("id", validarIdParam);

// Tarifa de una labor vigente en una fecha (para mostrarla en el formulario antes de guardar).
router.get("/tarifa", async (req: AuthRequest, res: Response) => {
  try {
    const q = req.query as Record<string, string | undefined>;
    const labor = await TipoLabor.findOne({ _id: id(q.laborId, "La labor"), userId: req.userId }).lean<Datos & { alicuotaIva: number; unidad?: string }>();
    if (!labor) return res.status(404).json({ message: "La labor no existe." });
    const tarifa = tarifaVigente(labor as never, fecha(q.fecha, "La fecha"));
    res.json(tarifa ? { ...tarifa, alicuotaIva: labor.alicuotaIva, unidad: labor.unidad ?? "planta" } : null);
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo obtener la tarifa.");
  }
});

router.get("/", async (req: AuthRequest, res: Response) => {
  try {
    const userId = new Types.ObjectId(req.userId);
    const filtro: Datos = { userId };
    const q = req.query as Record<string, string | undefined>;
    if (q.desde || q.hasta) {
      filtro.fecha = {
        ...(q.desde ? { $gte: fecha(q.desde, "Desde") } : {}),
        ...(q.hasta ? { $lte: fecha(q.hasta, "Hasta") } : {}),
      };
    }
    if (q.fincaId) filtro.fincaId = id(q.fincaId, "La finca");
    if (q.laborId) filtro.laborId = id(q.laborId, "La labor");
    if (q.clienteId) filtro.clienteId = id(q.clienteId, "El cliente");
    if (q.personaId) filtro["equipo.personaId"] = id(q.personaId, "La persona");
    if (q.orden === "sin") filtro.ordenId = { $exists: false };
    else if (q.orden === "con") filtro.ordenId = { $exists: true };
    else if (q.orden) filtro.ordenId = id(q.orden, "La orden");

    const trabajos = await DetalleOrdenCompra.find(filtro).sort({ fecha: -1, createdAt: -1 }).lean();

    // Resumen del listado filtrado: totales y lo que corresponde pagar a cada persona.
    const porPersona = new Map<string, { personaId: string; plantas: number; importe: number; sinTarifa: number }>();
    let plantas = 0, neto = 0, iva = 0, total = 0, costoPersonal = 0, sinOrden = 0, sinTarifa = 0;
    for (const t of trabajos) {
      plantas += t.cantidadPlantas; neto += t.neto; iva += t.iva; total += t.total;
      if (!t.ordenId) sinOrden += 1;
      if (t.costoPersonal !== null && t.costoPersonal !== undefined) costoPersonal += t.costoPersonal;
      else if (t.equipo?.length) sinTarifa += 1;
      for (const m of t.equipo ?? []) {
        const key = String(m.personaId);
        const fila = porPersona.get(key) ?? { personaId: key, plantas: 0, importe: 0, sinTarifa: 0 };
        fila.plantas += t.cantidadPlantas;
        if (m.importe === null || m.importe === undefined) fila.sinTarifa += 1;
        else fila.importe += m.importe;
        porPersona.set(key, fila);
      }
    }
    const r2 = (n: number) => Math.round(n * 100) / 100;
    res.json({
      trabajos,
      resumen: {
        cantidad: trabajos.length, plantas, neto: r2(neto), iva: r2(iva), total: r2(total),
        costoPersonal: r2(costoPersonal), sinOrden, sinTarifa,
        porPersona: [...porPersona.values()].map((f) => ({ ...f, importe: r2(f.importe) })),
      },
    });
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudieron obtener los trabajos.");
  }
});

router.post("/", async (req: AuthRequest, res: Response) => {
  try {
    const datos = await armarTrabajo(req.body ?? {}, req.userId!);
    const trabajo = await DetalleOrdenCompra.create({ ...datos, userId: req.userId });
    if (trabajo.ordenId) await recalcularOrden(trabajo.ordenId, req.userId!);
    res.status(201).json(trabajo);
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo guardar el trabajo.");
  }
});

router.put("/:id", async (req: AuthRequest, res: Response) => {
  try {
    const trabajo = await DetalleOrdenCompra.findOne({ _id: req.params.id, userId: req.userId });
    if (!trabajo) return res.status(404).json({ message: "No se encontró el trabajo." });
    const actual = trabajo.toObject() as Datos;
    if (!actual.fincaId || !actual.laborId) {
      return res.status(400).json({ message: "Este trabajo se cargó desde el expediente de la orden; editalo desde ahí." });
    }
    const ordenAnterior = trabajo.ordenId;
    const datos = await armarTrabajo(req.body ?? {}, req.userId!, actual);
    trabajo.set(datos);
    if (!datos.ordenId) trabajo.set("ordenId", undefined);
    if (!datos.maquinaId) trabajo.set("maquinaId", undefined);
    await trabajo.save();
    if (ordenAnterior && !mismoId(ordenAnterior, trabajo.ordenId)) await recalcularOrden(ordenAnterior, req.userId!);
    if (trabajo.ordenId) await recalcularOrden(trabajo.ordenId, req.userId!);
    res.json(trabajo);
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo actualizar el trabajo.");
  }
});

router.delete("/:id", async (req: AuthRequest, res: Response) => {
  try {
    const trabajo = await DetalleOrdenCompra.findOneAndDelete({ _id: req.params.id, userId: req.userId });
    if (!trabajo) return res.status(404).json({ message: "No se encontró el trabajo." });
    if (trabajo.ordenId) await recalcularOrden(trabajo.ordenId, req.userId!);
    res.json({ message: "Trabajo eliminado." });
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo eliminar el trabajo.");
  }
});

export default router;
