import { Router, Response } from "express";
import { Types } from "mongoose";
import { protect, AuthRequest } from "../middleware/authMiddleware";
import { PLAZO_COBRO_PREDETERMINADO,
  CATEGORIAS_LABOR,
  CONDICIONES_IVA,
  Cliente,
  CuentaBancaria,
  Empresa,
  Finca,
  IMPUESTOS_RETENCION,
  Maquina,
  Persona,
  ROLES_PERSONA,
  TIPOS_CUENTA,
  TIPOS_MAQUINA,
  TipoLabor,
  TipoRetencion,
  type CatalogoModel,
} from "../Models/catalogos";
import { responderErrorGuardado } from "../utils/httpErrors";
import DetalleOrdenCompra from "../Models/DetalleOrdenCompra";
import TrabajoTaller from "../Models/TrabajoTaller";
import Mantenimiento from "../Models/Mantenimiento";
import { DatosInvalidosError, fecha, importe, opcion, texto, textoOpcional, validarIdParam } from "../utils/validation";

type Datos = Record<string, unknown>;

// Clave para detectar duplicados sin importar mayúsculas, acentos ni espacios.
export const claveDe = (...partes: unknown[]) =>
  partes
    .map((parte) => String(parte ?? ""))
    .join(" ")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** CUIT/CUIL opcional: 11 dígitos con dígito verificador válido. Devuelve "XX-XXXXXXXX-X". */
const cuitOpcional = (value: unknown, campo = "El CUIT") => {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  const digits = raw.replace(/\D/g, "");
  if (digits.length !== 11) throw new DatosInvalidosError(`${campo} debe tener 11 dígitos.`);
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const suma = pesos.reduce((acc, peso, i) => acc + peso * Number(digits[i]), 0);
  const resto = 11 - (suma % 11);
  const verificador = resto === 11 ? 0 : resto === 10 ? 9 : resto;
  if (verificador !== Number(digits[10])) throw new DatosInvalidosError(`${campo} no es válido (revisá el dígito verificador).`);
  return `${digits.slice(0, 2)}-${digits.slice(2, 10)}-${digits[10]}`;
};

const emailOpcional = (value: unknown) => {
  const email = textoOpcional(value, "El email", { max: 120 });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new DatosInvalidosError("El email no es válido.");
  return email;
};

const opcionVacia = <T extends string>(value: unknown, opciones: readonly T[], campo: string) =>
  value === undefined || value === null || value === "" ? "" : opcion(value, opciones, campo);

/** Referencia opcional a otro catálogo del mismo usuario. */
const referencia = async (value: unknown, modelo: CatalogoModel, userId: string, campo: string) => {
  if (value === undefined || value === null || value === "") return undefined;
  if (!Types.ObjectId.isValid(String(value))) throw new DatosInvalidosError(`${campo} no es válido.`);
  const existe = await modelo.exists({ _id: value, userId });
  if (!existe) throw new DatosInvalidosError(`${campo} no existe.`);
  return new Types.ObjectId(String(value));
};


/** Mensaje si hay trabajos que usan el registro (no se puede borrar, solo desactivar). */
const usadoEnTrabajos = async (campo: string, id: string, userId: string) => {
  const n = await DetalleOrdenCompra.countDocuments({ [campo]: id, userId });
  return n ? `No se puede eliminar: se usa en ${n} ${n === 1 ? "trabajo" : "trabajos"}. Desactivalo para que no aparezca en las listas.` : null;
};

interface CatalogoConfig {
  modelo: CatalogoModel;
  nombre: string; // para mensajes: "el cliente"
  duplicado: string;
  orden: Record<string, 1 | -1>;
  /** Valida y normaliza los datos. `actual` es el registro guardado al editar. */
  validar: (datos: Datos, userId: string, actual?: Datos) => Promise<Datos> | Datos;
  clave: (datos: Datos) => string;
  /** Ajustes antes de guardar una edición (por ejemplo, historial de precios). */
  alActualizar?: (actual: Datos, nuevos: Datos) => Datos;
  /** Si devuelve un texto, no se permite eliminar (el registro está en uso). */
  enUso?: (id: string, userId: string) => Promise<string | null>;
}

const crearRouterCatalogo = (config: CatalogoConfig) => {
  const router = Router();
  router.use(protect);
  router.param("id", validarIdParam);

  router.get("/", async (req: AuthRequest, res: Response) => {
    try {
      const filtro: Datos = { userId: req.userId };
      if (req.query.activos === "true") filtro.activo = true;
      res.json(await config.modelo.find(filtro).sort(config.orden));
    } catch (error) {
      responderErrorGuardado(res, error, `No se pudo obtener ${config.nombre}.`);
    }
  });

  router.post("/", async (req: AuthRequest, res: Response) => {
    try {
      const datos = await config.validar(req.body ?? {}, req.userId!);
      const doc = await config.modelo.create({ ...datos, userId: req.userId, clave: config.clave(datos), activo: true });
      res.status(201).json(doc);
    } catch (error) {
      responderErrorGuardado(res, error, `No se pudo crear ${config.nombre}.`, config.duplicado);
    }
  });

  router.put("/:id", async (req: AuthRequest, res: Response) => {
    try {
      const actual = await config.modelo.findOne({ _id: req.params.id, userId: req.userId }).lean<Datos>();
      if (!actual) return res.status(404).json({ message: `No se encontró ${config.nombre}.` });
      const { activo, ...resto } = (req.body ?? {}) as Datos;
      let datos = await config.validar({ ...actual, ...resto }, req.userId!, actual);
      if (config.alActualizar) datos = config.alActualizar(actual, datos);
      if (activo !== undefined) datos.activo = activo === true || activo === "true";
      const doc = await config.modelo.findOneAndUpdate(
        { _id: req.params.id, userId: req.userId },
        { ...datos, clave: config.clave(datos) },
        { new: true, runValidators: true }
      );
      res.json(doc);
    } catch (error) {
      responderErrorGuardado(res, error, `No se pudo actualizar ${config.nombre}.`, config.duplicado);
    }
  });

  router.delete("/:id", async (req: AuthRequest, res: Response) => {
    try {
      const existe = await config.modelo.exists({ _id: req.params.id, userId: req.userId });
      if (!existe) return res.status(404).json({ message: `No se encontró ${config.nombre}.` });
      const motivo = config.enUso ? await config.enUso(String(req.params.id), String(req.userId)) : null;
      if (motivo) return res.status(409).json({ message: motivo });
      const doc = await config.modelo.findOneAndDelete({ _id: req.params.id, userId: req.userId });
      if (!doc) return res.status(404).json({ message: `No se encontró ${config.nombre}.` });
      res.json({ message: "Eliminado." });
    } catch (error) {
      responderErrorGuardado(res, error, `No se pudo eliminar ${config.nombre}.`);
    }
  });

  return router;
};

// ======================================================================
// CATÁLOGOS
// ======================================================================

export const clientesRouter = crearRouterCatalogo({
  modelo: Cliente,
  nombre: "el cliente",
  enUso: async (id, userId) => {
    const fincas = await Finca.countDocuments({ clienteId: id, userId });
    return fincas ? `No se puede eliminar: tiene ${fincas} ${fincas === 1 ? "finca asociada" : "fincas asociadas"}. Desactivalo o cambiá primero el cliente de esas fincas.` : null;
  },
  duplicado: "Ya existe un cliente con ese nombre.",
  orden: { nombre: 1 },
  clave: (d) => claveDe(d.nombre),
  validar: (d) => ({
    nombre: texto(d.nombre, "El nombre", { max: 150 }),
    cuit: cuitOpcional(d.cuit),
    condicionIva: opcionVacia(d.condicionIva, CONDICIONES_IVA, "La condición de IVA"),
    email: emailOpcional(d.email),
    telefono: textoOpcional(d.telefono, "El teléfono", { max: 40 }),
    observaciones: textoOpcional(d.observaciones, "Las observaciones"),
  }),
});

export const fincasRouter = crearRouterCatalogo({
  modelo: Finca,
  nombre: "la finca",
  enUso: (id, userId) => usadoEnTrabajos("fincaId", id, userId),
  duplicado: "Ya existe una finca con ese nombre.",
  orden: { nombre: 1 },
  clave: (d) => claveDe(d.nombre),
  validar: async (d, userId) => ({
    nombre: texto(d.nombre, "El nombre", { max: 150 }),
    clienteId: await referencia(d.clienteId, Cliente, userId, "El cliente"),
    ubicacion: textoOpcional(d.ubicacion, "La ubicación", { max: 200 }),
    observaciones: textoOpcional(d.observaciones, "Las observaciones"),
  }),
});

export const laboresRouter = crearRouterCatalogo({
  modelo: TipoLabor,
  nombre: "el tipo de labor",
  enUso: (id, userId) => usadoEnTrabajos("laborId", id, userId),
  duplicado: "Ya existe un tipo de labor con ese nombre.",
  orden: { categoria: 1, nombre: 1 },
  clave: (d) => claveDe(d.nombre),
  validar: (d) => ({
    nombre: texto(d.nombre, "El nombre", { max: 100 }),
    categoria: opcion(d.categoria ?? "General", CATEGORIAS_LABOR, "La categoría"),
    unidad: texto(d.unidad ?? "planta", "La unidad", { max: 30 }),
    precioUnitario: importe(d.precioUnitario, "Precio unitario"),
    alicuotaIva: importe(d.alicuotaIva ?? 10.5, "Alícuota de IVA", { mayorACero: false }),
    pagoPorPlanta: d.pagoPorPlanta === undefined || d.pagoPorPlanta === null || d.pagoPorPlanta === "" ? null : importe(d.pagoPorPlanta, "Pago al maquinista por planta", { mayorACero: false }),
    vigenteDesde: d.vigenteDesde ? fecha(d.vigenteDesde, "La fecha de vigencia") : new Date(new Date().toISOString().slice(0, 10)),
    observaciones: textoOpcional(d.observaciones, "Las observaciones"),
  }),
  // Si cambia el precio o el pago, el anterior queda en el historial hasta el día previo a la nueva vigencia.
  alActualizar: (actual, nuevos) => {
    const historial = Array.isArray(actual.historialPrecios) ? [...(actual.historialPrecios as Datos[])] : [];
    const pagoActual = actual.pagoPorPlanta ?? null;
    const pagoNuevo = nuevos.pagoPorPlanta ?? null;
    // Definir el pago por primera vez no es un cambio de tarifa: no exige nueva vigencia.
    if (Number(actual.precioUnitario) !== Number(nuevos.precioUnitario) || (pagoActual !== null && pagoActual !== pagoNuevo)) {
      const desdeNuevo = nuevos.vigenteDesde as Date;
      if (actual.vigenteDesde && desdeNuevo <= new Date(actual.vigenteDesde as Date)) {
        throw new DatosInvalidosError("Para cambiar el precio o el pago, indicá una fecha de vigencia posterior a la vigente.");
      }
      const hasta = new Date(desdeNuevo.getTime() - 24 * 60 * 60 * 1000);
      historial.push({ precio: actual.precioUnitario, pagoPorPlanta: pagoActual, desde: actual.vigenteDesde, hasta });
    }
    return { ...nuevos, historialPrecios: historial };
  },
});

export const personasRouter = crearRouterCatalogo({
  modelo: Persona,
  nombre: "la persona",
  enUso: async (id, userId) => {
    const enTrabajos = await usadoEnTrabajos("equipo.personaId", id, userId);
    if (enTrabajos) return enTrabajos;
    const enMantenimiento = await Mantenimiento.countDocuments({ personas: id, userId });
    if (enMantenimiento) return `No se puede eliminar: figura en ${enMantenimiento} ${enMantenimiento === 1 ? "mantenimiento" : "mantenimientos"}. Desactivala para que no aparezca en las listas.`;
    const enTaller = await TrabajoTaller.countDocuments({ personas: id, userId });
    if (enTaller) return `No se puede eliminar: figura en ${enTaller} ${enTaller === 1 ? "trabajo" : "trabajos"} de taller. Desactivala para que no aparezca en las listas.`;
    const maquinas = await Maquina.countDocuments({ responsableId: id, userId });
    return maquinas ? `No se puede eliminar: es responsable de ${maquinas} ${maquinas === 1 ? "máquina" : "máquinas"}. Desactivala o cambiá primero el responsable.` : null;
  },
  duplicado: "Ya existe una persona con ese nombre.",
  orden: { nombre: 1 },
  clave: (d) => claveDe(d.nombre),
  validar: (d) => ({
    nombre: texto(d.nombre, "El nombre", { max: 120 }),
    rol: opcion(d.rol ?? "Maquinista", ROLES_PERSONA, "El rol"),
    telefono: textoOpcional(d.telefono, "El teléfono", { max: 40 }),
    observaciones: textoOpcional(d.observaciones, "Las observaciones"),
  }),
});

export const maquinasRouter = crearRouterCatalogo({
  modelo: Maquina,
  nombre: "la máquina",
  enUso: async (id, userId) => {
    const enTrabajos = await usadoEnTrabajos("maquinaId", id, userId);
    if (enTrabajos) return enTrabajos;
    const n = await Mantenimiento.countDocuments({ maquinaId: id, userId });
    return n ? `No se puede eliminar: tiene ${n} ${n === 1 ? "mantenimiento registrado" : "mantenimientos registrados"}. Desactivala para que no aparezca en las listas.` : null;
  },
  duplicado: "Ya existe una máquina con ese nombre.",
  orden: { nombre: 1 },
  clave: (d) => claveDe(d.nombre),
  validar: async (d, userId) => ({
    nombre: texto(d.nombre, "El nombre", { max: 120 }),
    tipo: opcion(d.tipo, TIPOS_MAQUINA, "Tipo de máquina (podadora lateral o techera)"),
    responsableId: await referencia(d.responsableId, Persona, userId, "El responsable"),
    patente: textoOpcional(d.patente, "La patente", { max: 20 }),
    observaciones: textoOpcional(d.observaciones, "Las observaciones"),
  }),
});

export const cuentasRouter = crearRouterCatalogo({
  modelo: CuentaBancaria,
  nombre: "la cuenta bancaria",
  duplicado: "Esa cuenta ya está cargada.",
  orden: { banco: 1, numero: 1 },
  clave: (d) => claveDe(d.banco, d.numero),
  validar: (d) => {
    const cbu = String(d.cbu ?? "").replace(/\D/g, "");
    if (cbu && cbu.length !== 22) throw new DatosInvalidosError("El CBU debe tener 22 dígitos.");
    return {
      banco: texto(d.banco, "El banco", { max: 80 }),
      numero: texto(d.numero, "El número de cuenta", { max: 60 }),
      tipo: opcion(d.tipo ?? "Cuenta corriente", TIPOS_CUENTA, "El tipo de cuenta"),
      cbu,
      alias: textoOpcional(d.alias, "El alias", { max: 40 }),
      observaciones: textoOpcional(d.observaciones, "Las observaciones"),
    };
  },
});

export const retencionesRouter = crearRouterCatalogo({
  modelo: TipoRetencion,
  nombre: "el tipo de retención",
  duplicado: "Ya existe un tipo de retención con ese nombre.",
  orden: { impuesto: 1, nombre: 1 },
  clave: (d) => claveDe(d.nombre),
  validar: (d) => ({
    nombre: texto(d.nombre, "El nombre", { max: 100 }),
    impuesto: opcion(d.impuesto, IMPUESTOS_RETENCION, "El impuesto"),
    jurisdiccion: textoOpcional(d.jurisdiccion, "La jurisdicción", { max: 80 }),
    regimen: textoOpcional(d.regimen, "El régimen", { max: 80 }),
    observaciones: textoOpcional(d.observaciones, "Las observaciones"),
  }),
});

// ======================================================================
// DATOS DE LA EMPRESA (un único registro por usuario)
// ======================================================================

const plazoCobro = (valor: unknown) => {
  if (valor === undefined || valor === null || valor === "") return PLAZO_COBRO_PREDETERMINADO;
  const n = Number(valor);
  if (!Number.isInteger(n) || n < 0 || n > 365) throw new DatosInvalidosError("Plazo de cobro: ingresá una cantidad de días entre 0 y 365.");
  return n;
};

export const empresaRouter = Router();
empresaRouter.use(protect);

empresaRouter.get("/", async (req: AuthRequest, res: Response) => {
  try {
    const empresa = await Empresa.findOne({ userId: req.userId });
    res.json(empresa ?? { razonSocial: "", nombreFantasia: "", cuit: "", condicionIva: "", ingresosBrutos: "", domicilio: "", puntoVenta: "", email: "", telefono: "", plazoCobroDias: PLAZO_COBRO_PREDETERMINADO });
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudieron obtener los datos de la empresa.");
  }
});

empresaRouter.put("/", async (req: AuthRequest, res: Response) => {
  try {
    const d = (req.body ?? {}) as Datos;
    const puntoVenta = String(d.puntoVenta ?? "").replace(/\D/g, "");
    if (puntoVenta.length > 5) throw new DatosInvalidosError("El punto de venta tiene hasta 5 dígitos.");
    const datos = {
      razonSocial: texto(d.razonSocial, "La razón social", { max: 150 }),
      nombreFantasia: textoOpcional(d.nombreFantasia, "El nombre de fantasía", { max: 150 }),
      cuit: cuitOpcional(d.cuit),
      condicionIva: opcionVacia(d.condicionIva, CONDICIONES_IVA, "La condición de IVA"),
      ingresosBrutos: textoOpcional(d.ingresosBrutos, "Ingresos Brutos", { max: 40 }),
      domicilio: textoOpcional(d.domicilio, "El domicilio", { max: 200 }),
      puntoVenta: puntoVenta ? puntoVenta.padStart(5, "0") : "",
      inicioActividades: d.inicioActividades ? fecha(d.inicioActividades, "El inicio de actividades") : undefined,
      email: emailOpcional(d.email),
      telefono: textoOpcional(d.telefono, "El teléfono", { max: 40 }),
      plazoCobroDias: plazoCobro(d.plazoCobroDias),
    };
    const empresa = await Empresa.findOneAndUpdate({ userId: req.userId }, { ...datos, userId: req.userId }, { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true });
    res.json(empresa);
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudieron guardar los datos de la empresa.");
  }
});
