export const TIPOS_MANTENIMIENTO = ["Preventivo", "Reparación", "Repuestos", "Otro"] as const;
export type TipoMantenimiento = (typeof TIPOS_MANTENIMIENTO)[number];

export interface Mantenimiento {
  _id: string;
  fecha: string;
  maquinaId: string;
  tipo: TipoMantenimiento;
  descripcion: string;
  horasUso?: number;
  proveedor?: string;
  comprobante?: string;
  importe: number;
  hasIVA: boolean;
  personas: string[];
  enlaceCorreo?: string;
  observaciones?: string;
}

export interface ResumenMaquina {
  maquinaId: string;
  cantidad: number;
  /** Null para el usuario de mantenimiento (no ve totales). */
  total: number | null;
  ultimo?: string;
  horasUso?: number;
}

export interface ResumenMantenimiento {
  cantidad: number;
  total: number | null;
  porMaquina: ResumenMaquina[];
}

export interface MantenimientoInput {
  fecha: string;
  maquinaId: string;
  tipo: TipoMantenimiento | "";
  descripcion: string;
  horasUso: number | "";
  proveedor: string;
  comprobante: string;
  importe: number | "";
  hasIVA: boolean;
  personas: string[];
  enlaceCorreo: string;
  observaciones: string;
}
