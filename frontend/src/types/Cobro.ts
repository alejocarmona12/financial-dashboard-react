export type EstadoCobro = "Pendiente" | "Acreditado" | "Cancelado";
export const MEDIOS_PAGO = ["Transferencia", "Cheque", "Efectivo"] as const;
export type MedioPago = (typeof MEDIOS_PAGO)[number];
export const TIPOS_CHEQUE = ["E-cheq", "Físico"] as const;
export const ESTADOS_CHEQUE = ["En cartera", "Endosado", "Cambiado en financiera", "Depositado", "Rechazado"] as const;
export type EstadoCheque = (typeof ESTADOS_CHEQUE)[number];

/** Cheque recibido en un cobro. */
export interface Cheque {
  _id?: string;
  tipo: (typeof TIPOS_CHEQUE)[number];
  numero: string;
  banco: string;
  librador: string;
  fechaPago: string;
  importe: number | "";
  estado: EstadoCheque;
  fechaEstado?: string;
  destino?: string;
  importeRecibido?: number;
  observaciones?: string;
}

/** Cheque en la lista de cheques (con los datos de su cobro). */
export interface ChequeListado extends Omit<Cheque, "importe"> {
  _id: string;
  importe: number;
  cobroId: string;
  numeroOrdenPago: string;
  cliente: string;
  fechaCobro: string;
  facturas: string[];
}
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
  medioPago?: MedioPago;
  cheques?: Cheque[];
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
  medioPago: MedioPago;
  cheques: Cheque[];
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
