export type EstadoCobro = "Pendiente" | "Acreditado" | "Cancelado";
export const TIPOS_RETENCION = ["IVA", "Ganancias", "IIBB", "SUSS", "Otros"] as const;
export type TipoRetencionImpuesto = (typeof TIPOS_RETENCION)[number];

export interface Aplicacion {
  facturaId: string;
  ordenId?: string;
  importe: number;
  facturaNumero?: string;
}

export interface RetencionCobro {
  tipo: TipoRetencionImpuesto;
  tipoRetencionId?: string;
  importe: number | "";
  certificado?: string;
  fecha?: string;
  facturaId?: string;
  baseImponible?: number;
}

export interface Cobro {
  _id: string;
  numeroOrdenPago: string;
  cliente: string;
  clienteId?: string;
  fecha: string;
  fechaAcreditacion?: string;
  estado: EstadoCobro;
  cuentaId?: string;
  banco?: string;
  importeBruto: number;
  aplicaciones: Aplicacion[];
  iibb: number;
  ganancias: number;
  ivaRetenido: number;
  suss: number;
  otrasRetenciones?: number;
  otrosDescuentos: number;
  totalDescuentos: number;
  netoCobrado: number;
  observaciones?: string;
  enlaceCorreo?: string;
  retenciones?: RetencionCobro[];
}

export interface ResumenCobros {
  cantidad: number;
  bruto: number;
  descuentos: number;
  acreditado: number;
  pendientesAcreditar: number;
  netoPendiente: number;
}

export interface FacturaPendiente {
  _id: string;
  numero: string;
  fecha: string;
  cliente: string;
  ordenId?: string;
  total: number;
  estado: string;
  /** Bruto aplicado por cobros acreditados. */
  cobrado: number;
  /** Bruto aplicado por cobros no cancelados (incluye pendientes de acreditar). */
  comprometido: number;
  saldo: number;
}

export interface RetencionListado {
  _id: string;
  tipo: TipoRetencionImpuesto;
  importe: number;
  certificado?: string;
  fecha: string;
  numeroOrdenPago: string;
  cliente: string;
  facturaNumero: string;
}

export interface CobroInput {
  numeroOrdenPago: string;
  clienteId: string;
  fecha: string;
  estado: EstadoCobro;
  fechaAcreditacion: string;
  cuentaId: string;
  aplicaciones: Array<{ facturaId: string; importe: number | "" }>;
  retenciones: RetencionCobro[];
  otrosDescuentos: number | "";
  transferencia: number | "";
  observaciones: string;
  enlaceCorreo: string;
}

export interface FacturaInput {
  numero: string;
  fecha: string;
  clienteId: string;
  ordenId: string;
  neto: number | "";
  iva: number | "";
  observaciones: string;
  enlaceCorreo: string;
}
