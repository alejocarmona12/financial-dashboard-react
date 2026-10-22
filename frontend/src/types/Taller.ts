export const TIPOS_TALLER = ["Tornería", "Mecánica agrícola", "Metalúrgica", "Otro"] as const;
export const ESTADOS_TALLER = ["En curso", "Terminado", "Facturado", "Cancelado"] as const;
export const CONCEPTOS_ITEM = ["Mano de obra", "Material"] as const;
/** Alícuotas de IVA vigentes; el usuario elige la de cada trabajo. */
export const ALICUOTAS_IVA = [21, 10.5, 27, 0] as const;

export type TipoTaller = (typeof TIPOS_TALLER)[number];
export type EstadoTaller = (typeof ESTADOS_TALLER)[number];
export type ConceptoItem = (typeof CONCEPTOS_ITEM)[number];

export interface ItemTaller {
  concepto: ConceptoItem;
  descripcion: string;
  cantidad: number;
  unidad?: string;
  precioUnitario: number;
  subtotal: number;
}

export interface TrabajoTaller {
  _id: string;
  numero: string;
  fecha: string;
  clienteId?: string;
  cliente: string;
  tipo: TipoTaller;
  descripcion: string;
  equipo?: string;
  items: ItemTaller[];
  manoDeObra: number;
  materiales: number;
  neto: number;
  alicuotaIva: number;
  iva: number;
  total: number;
  personas: string[];
  estado: EstadoTaller;
  presupuestoId?: string;
  ordenId?: string;
  facturaId?: string;
  enlaceCorreo?: string;
  observaciones?: string;
}

export interface ResumenTaller {
  cantidad: number;
  enCurso: number;
  neto: number;
  manoDeObra: number;
  materiales: number;
  sinFacturar: number;
  netoSinFacturar: number;
}

export interface ItemInput {
  concepto: ConceptoItem;
  descripcion: string;
  cantidad: number | "";
  unidad: string;
  precioUnitario: number | "";
}

export interface TallerInput {
  numero: string;
  fecha: string;
  clienteId: string;
  cliente: string;
  tipo: TipoTaller | "";
  descripcion: string;
  equipo: string;
  items: ItemInput[];
  alicuotaIva: number | "";
  personas: string[];
  estado: EstadoTaller;
  presupuestoId: string;
  ordenId: string;
  facturaId: string;
  enlaceCorreo: string;
  observaciones: string;
}
