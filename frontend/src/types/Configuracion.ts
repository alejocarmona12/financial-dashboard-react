// Catálogos de Configuración (datos maestros que se eligen de una lista en el resto del sistema).

export const CONDICIONES_IVA = ["Responsable Inscripto", "Monotributista", "Exento", "Consumidor Final", "Otro"] as const;
export const CATEGORIAS_LABOR = ["General", "Fry Dragon"] as const;
export const ROLES_PERSONA = ["Maquinista", "Ayudante", "Operador", "Administración", "Otro"] as const;
/** Las máquinas son de dos clases: podadora lateral y podadora techera. */
export const TIPOS_MAQUINA = ["Podadora lateral", "Podadora techera"] as const;
export const TIPOS_CUENTA = ["Cuenta corriente", "Caja de ahorro", "Otra"] as const;
export const IMPUESTOS_RETENCION = ["IVA", "Ganancias", "IIBB", "SUSS", "Otro"] as const;

export interface CatalogoBase {
  _id: string;
  activo: boolean;
  observaciones?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Empresa {
  razonSocial: string;
  nombreFantasia: string;
  cuit: string;
  condicionIva: string;
  ingresosBrutos: string;
  domicilio: string;
  puntoVenta: string;
  inicioActividades?: string;
  email: string;
  telefono: string;
  /** Días desde la factura hasta que se acredita el pago. */
  plazoCobroDias?: number | "";
}

export interface Cliente extends CatalogoBase {
  nombre: string;
  cuit: string;
  condicionIva: string;
  email: string;
  telefono: string;
}

export interface Finca extends CatalogoBase {
  nombre: string;
  clienteId?: string;
  ubicacion: string;
}

export interface TipoLabor extends CatalogoBase {
  nombre: string;
  categoria: (typeof CATEGORIAS_LABOR)[number];
  unidad: string;
  precioUnitario: number;
  alicuotaIva: number;
  /** Lo que cobra cada maquinista por planta. Null = todavía no definido. */
  pagoPorPlanta?: number | null;
  vigenteDesde?: string;
  historialPrecios: Array<{ precio: number; pagoPorPlanta?: number | null; desde?: string; hasta?: string }>;
}

export interface Persona extends CatalogoBase {
  nombre: string;
  rol: (typeof ROLES_PERSONA)[number];
  telefono: string;
}

export interface Maquina extends CatalogoBase {
  nombre: string;
  /** Puede traer un tipo anterior (Tractor, Camioneta, Otro) en registros viejos. */
  tipo: (typeof TIPOS_MAQUINA)[number] | string;
  responsableId?: string;
  patente: string;
}

export interface CuentaBancaria extends CatalogoBase {
  banco: string;
  numero: string;
  tipo: (typeof TIPOS_CUENTA)[number];
  cbu: string;
  alias: string;
}

export interface TipoRetencion extends CatalogoBase {
  nombre: string;
  impuesto: (typeof IMPUESTOS_RETENCION)[number];
  jurisdiccion: string;
  regimen: string;
}

export type CatalogoId = "clientes" | "fincas" | "labores" | "personas" | "maquinas" | "cuentas" | "retenciones";
