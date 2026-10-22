import { Schema, model, type Model } from "mongoose";

// ======================================================================
// CATÁLOGOS DE CONFIGURACIÓN
// Datos que se cargan una vez y después se eligen de una lista en el resto
// del sistema. Todos pertenecen a un usuario (aislamiento de datos) y se
// pueden desactivar sin borrarlos.
// ======================================================================

const base = { userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true }, activo: { type: Boolean, default: true } };
const opciones = { timestamps: true };

// Nombre en minúsculas y sin acentos: evita duplicados como "ARGENTI LEMON" / "Argenti Lemon".
const clave = { type: String, required: true, select: false };

export const CONDICIONES_IVA = ["Responsable Inscripto", "Monotributista", "Exento", "Consumidor Final", "Otro"] as const;

export const PLAZO_COBRO_PREDETERMINADO = 20;

const empresaSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    razonSocial: { type: String, default: "", trim: true },
    nombreFantasia: { type: String, default: "", trim: true },
    cuit: { type: String, default: "", trim: true },
    condicionIva: { type: String, enum: [...CONDICIONES_IVA, ""], default: "" },
    ingresosBrutos: { type: String, default: "", trim: true },
    domicilio: { type: String, default: "", trim: true },
    puntoVenta: { type: String, default: "", trim: true },
    inicioActividades: { type: Date },
    email: { type: String, default: "", trim: true },
    telefono: { type: String, default: "", trim: true },
    // Días desde la factura hasta que el cliente acredita el pago (lo informó el usuario: 20).
    plazoCobroDias: { type: Number, min: 0, max: 365, default: PLAZO_COBRO_PREDETERMINADO },
  },
  opciones
);

const clienteSchema = new Schema(
  {
    ...base,
    nombre: { type: String, required: true, trim: true },
    clave,
    cuit: { type: String, default: "", trim: true },
    condicionIva: { type: String, enum: [...CONDICIONES_IVA, ""], default: "" },
    email: { type: String, default: "", trim: true },
    telefono: { type: String, default: "", trim: true },
    observaciones: { type: String, default: "", trim: true },
  },
  opciones
);
clienteSchema.index({ userId: 1, clave: 1 }, { unique: true });

const fincaSchema = new Schema(
  {
    ...base,
    nombre: { type: String, required: true, trim: true },
    clave,
    clienteId: { type: Schema.Types.ObjectId, ref: "Cliente" },
    ubicacion: { type: String, default: "", trim: true },
    observaciones: { type: String, default: "", trim: true },
  },
  opciones
);
fincaSchema.index({ userId: 1, clave: 1 }, { unique: true });

export const CATEGORIAS_LABOR = ["General", "Fry Dragon"] as const;

const tipoLaborSchema = new Schema(
  {
    ...base,
    nombre: { type: String, required: true, trim: true },
    clave,
    categoria: { type: String, enum: CATEGORIAS_LABOR, default: "General" },
    unidad: { type: String, default: "planta", trim: true },
    precioUnitario: { type: Number, required: true, min: 0 },
    alicuotaIva: { type: Number, required: true, min: 0, default: 10.5 },
    // Lo que se le paga a cada maquinista por unidad (planta). Vacío = todavía no definido.
    pagoPorPlanta: { type: Number, min: 0, default: null },
    vigenteDesde: { type: Date },
    // Cada cambio de precio o de pago queda registrado con su período de vigencia.
    historialPrecios: [{ _id: false, precio: Number, pagoPorPlanta: Number, desde: Date, hasta: Date }],
    observaciones: { type: String, default: "", trim: true },
  },
  opciones
);
tipoLaborSchema.index({ userId: 1, clave: 1 }, { unique: true });

export const ROLES_PERSONA = ["Maquinista", "Ayudante", "Operador", "Administración", "Otro"] as const;

const personaSchema = new Schema(
  {
    ...base,
    nombre: { type: String, required: true, trim: true },
    clave,
    rol: { type: String, enum: ROLES_PERSONA, default: "Maquinista" },
    telefono: { type: String, default: "", trim: true },
    observaciones: { type: String, default: "", trim: true },
  },
  opciones
);
personaSchema.index({ userId: 1, clave: 1 }, { unique: true });

// Las máquinas de la empresa son de dos clases: podadora lateral y podadora techera.
export const TIPOS_MAQUINA = ["Podadora lateral", "Podadora techera"] as const;
// Tipos usados antes: se aceptan al leer para no invalidar registros existentes.
const TIPOS_MAQUINA_ANTERIORES = ["Tractor", "Camioneta", "Otro"] as const;

const maquinaSchema = new Schema(
  {
    ...base,
    nombre: { type: String, required: true, trim: true },
    clave,
    tipo: { type: String, enum: [...TIPOS_MAQUINA, ...TIPOS_MAQUINA_ANTERIORES], required: true },
    responsableId: { type: Schema.Types.ObjectId, ref: "Persona" },
    patente: { type: String, default: "", trim: true },
    observaciones: { type: String, default: "", trim: true },
  },
  opciones
);
maquinaSchema.index({ userId: 1, clave: 1 }, { unique: true });

export const TIPOS_CUENTA = ["Cuenta corriente", "Caja de ahorro", "Otra"] as const;

const cuentaBancariaSchema = new Schema(
  {
    ...base,
    banco: { type: String, required: true, trim: true },
    numero: { type: String, required: true, trim: true },
    clave,
    tipo: { type: String, enum: TIPOS_CUENTA, default: "Cuenta corriente" },
    cbu: { type: String, default: "", trim: true },
    alias: { type: String, default: "", trim: true },
    observaciones: { type: String, default: "", trim: true },
  },
  opciones
);
cuentaBancariaSchema.index({ userId: 1, clave: 1 }, { unique: true });

export const IMPUESTOS_RETENCION = ["IVA", "Ganancias", "IIBB", "SUSS", "Otro"] as const;

const tipoRetencionSchema = new Schema(
  {
    ...base,
    nombre: { type: String, required: true, trim: true },
    clave,
    impuesto: { type: String, enum: IMPUESTOS_RETENCION, required: true },
    jurisdiccion: { type: String, default: "", trim: true },
    regimen: { type: String, default: "", trim: true },
    observaciones: { type: String, default: "", trim: true },
  },
  opciones
);
tipoRetencionSchema.index({ userId: 1, clave: 1 }, { unique: true });

export const Empresa = model("Empresa", empresaSchema);
export const Cliente = model("Cliente", clienteSchema);
export const Finca = model("Finca", fincaSchema);
export const TipoLabor = model("TipoLabor", tipoLaborSchema);
export const Persona = model("Persona", personaSchema);
export const Maquina = model("Maquina", maquinaSchema);
export const CuentaBancaria = model("CuentaBancaria", cuentaBancariaSchema);
export const TipoRetencion = model("TipoRetencion", tipoRetencionSchema);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type CatalogoModel = Model<any>;
