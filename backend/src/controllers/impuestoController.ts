import { Router, Response } from "express";
import ConfiguracionImpuestos from "../Models/ConfiguracionImpuestos";
import GananciasPeriodo from "../Models/GananciasPeriodo";
import BienDeUso from "../Models/BienDeUso";
import { protect, AuthRequest } from "../middleware/authMiddleware";
import { responderErrorGuardado } from "../utils/httpErrors";
import { DatosInvalidosError, importe, textoOpcional, validarIdParam } from "../utils/validation";
import { calcularGanancias, validarBien, validarPeriodo } from "../services/gananciasService";
import { obtenerConfiguracion, posicionIva } from "../services/ivaService";

// /api/impuestos — posición de IVA mensual, IIBB y datos que carga el contador.
const router = Router();
router.use(protect);
router.param("id", validarIdParam);

const anioValido = (valor: unknown) => {
  const anio = Number(valor ?? new Date().getFullYear());
  if (!Number.isInteger(anio) || anio < 2000 || anio > 2100) throw new DatosInvalidosError("El año no es válido.");
  return anio;
};

router.get("/iva", async (req: AuthRequest, res: Response) => {
  try {
    res.json(await posicionIva(req.userId!, anioValido(req.query.anio)));
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo calcular la posición de IVA.");
  }
});

router.get("/configuracion", async (req: AuthRequest, res: Response) => {
  try {
    res.json(await obtenerConfiguracion(req.userId!));
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo cargar la configuración de impuestos.");
  }
});

router.put("/configuracion", async (req: AuthRequest, res: Response) => {
  try {
    const d = (req.body ?? {}) as Record<string, unknown>;
    const periodo = String(d.ivaPeriodoInicio ?? "").trim();
    if (periodo && !/^\d{4}-(0[1-9]|1[0-2])$/.test(periodo)) throw new DatosInvalidosError("Período de inicio: usá el formato AAAA-MM (por ejemplo 2025-01).");
    const vacio = (v: unknown) => v === undefined || v === null || v === "";
    const alicuota = vacio(d.iibbAlicuota) ? undefined : importe(d.iibbAlicuota, "Alícuota de IIBB", { mayorACero: false });
    if (alicuota !== undefined && alicuota > 100) throw new DatosInvalidosError("Alícuota de IIBB: ingresá un porcentaje (por ejemplo 3.5).");
    const datos = {
      ivaPeriodoInicio: periodo,
      ivaSaldoTecnicoInicial: vacio(d.ivaSaldoTecnicoInicial) ? 0 : importe(d.ivaSaldoTecnicoInicial, "Saldo técnico a favor", { mayorACero: false }),
      ivaSaldoLibreInicial: vacio(d.ivaSaldoLibreInicial) ? 0 : importe(d.ivaSaldoLibreInicial, "Saldo de libre disponibilidad", { mayorACero: false }),
      observaciones: textoOpcional(d.observaciones, "Las observaciones"),
    };
    const config = await ConfiguracionImpuestos.findOneAndUpdate(
      { userId: req.userId },
      { $set: { ...datos, userId: req.userId, ...(alicuota !== undefined ? { iibbAlicuota: alicuota } : {}) }, ...(alicuota === undefined ? { $unset: { iibbAlicuota: 1 } } : {}) },
      { upsert: true, new: true, runValidators: true }
    ).lean();
    res.json(config);
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo guardar la configuración de impuestos.");
  }
});

// ── Ganancias ──────────────────────────────────────────────────────────────
router.get("/ganancias", async (req: AuthRequest, res: Response) => {
  try {
    res.json(await calcularGanancias(req.userId!, anioValido(req.query.anio)));
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo calcular Ganancias.");
  }
});

router.get("/ganancias/:anio/datos", async (req: AuthRequest, res: Response) => {
  try {
    res.json((await GananciasPeriodo.findOne({ userId: req.userId, anio: anioValido(req.params.anio) }).lean()) ?? null);
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudieron cargar los datos de Ganancias.");
  }
});

router.put("/ganancias/:anio", async (req: AuthRequest, res: Response) => {
  try {
    const anio = anioValido(req.params.anio);
    const datos = validarPeriodo(req.body ?? {});
    const periodo = await GananciasPeriodo.findOneAndUpdate(
      { userId: req.userId, anio },
      { $set: { ...datos, userId: req.userId, anio } },
      { upsert: true, new: true, runValidators: true }
    ).lean();
    res.json(periodo);
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudieron guardar los datos de Ganancias.");
  }
});

router.post("/bienes", async (req: AuthRequest, res: Response) => {
  try {
    const bien = await BienDeUso.create({ ...(await validarBien(req.body ?? {}, req.userId!)), userId: req.userId });
    res.status(201).json(bien);
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo guardar el bien de uso.");
  }
});

router.put("/bienes/:id", async (req: AuthRequest, res: Response) => {
  try {
    const bien = await BienDeUso.findOne({ _id: req.params.id, userId: req.userId });
    if (!bien) return res.status(404).json({ message: "Bien de uso no encontrado." });
    const datos = await validarBien(req.body ?? {}, req.userId!);
    bien.set(datos);
    for (const k of ["maquinaId", "compraId", "fechaBaja"] as const) if (!datos[k]) bien.set(k, undefined);
    await bien.save();
    res.json(bien);
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo actualizar el bien de uso.");
  }
});

router.delete("/bienes/:id", async (req: AuthRequest, res: Response) => {
  try {
    const borrado = await BienDeUso.findOneAndDelete({ _id: req.params.id, userId: req.userId });
    if (!borrado) return res.status(404).json({ message: "Bien de uso no encontrado." });
    res.json({ message: "Bien de uso eliminado." });
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo eliminar el bien de uso.");
  }
});

export default router;
