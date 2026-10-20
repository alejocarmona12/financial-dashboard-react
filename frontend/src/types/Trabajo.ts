// Trabajo realizado (parte diario). Mismo registro que los "trabajos" del expediente de una orden.

export interface MiembroEquipo {
  personaId: string;
  /** Lo que cobra esta persona por el trabajo. Null si la labor no tiene pago por planta definido. */
  importe: number | null;
}

export interface Trabajo {
  _id: string;
  fecha?: string;
  clienteId?: string;
  fincaId?: string;
  laborId?: string;
  maquinaId?: string;
  ordenId?: string;
  tipoTrabajo: string;
  cantidadPlantas: number;
  precioUnitario: number;
  alicuotaIva: number;
  neto: number;
  iva: number;
  total: number;
  pagoPorPlanta?: number | null;
  equipo?: MiembroEquipo[];
  costoPersonal?: number | null;
  observaciones?: string;
}

export interface ResumenTrabajos {
  cantidad: number;
  plantas: number;
  neto: number;
  iva: number;
  total: number;
  costoPersonal: number;
  sinOrden: number;
  sinTarifa: number;
  porPersona: Array<{ personaId: string; plantas: number; importe: number; sinTarifa: number }>;
}

export interface FiltrosTrabajos {
  desde?: string;
  hasta?: string;
  fincaId?: string;
  laborId?: string;
  personaId?: string;
  /** "sin", "con" o el id de una orden. */
  orden?: string;
}

export interface TrabajoInput {
  fecha: string;
  fincaId: string;
  laborId: string;
  cantidadPlantas: number | "";
  maquinaId: string;
  equipo: string[];
  ordenId: string;
  observaciones: string;
}

export interface Tarifa {
  precioUnitario: number;
  pagoPorPlanta: number | null;
  alicuotaIva: number;
  unidad: string;
}
