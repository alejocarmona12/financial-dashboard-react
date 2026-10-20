export interface TrabajoOC {
  _id: string;
  tipoTrabajo: string;
  laterales: number;
  techo: number;
  cantidadPlantas: number;
  precioUnitario: number;
  alicuotaIva: number;
  neto: number;
  iva: number;
  total: number;
  observaciones?: string;
}

export interface FacturaOC {
  _id: string;
  numero: string;
  fecha: string;
  cliente: string;
  neto: number;
  iva: number;
  total: number;
  estado: "Pendiente" | "Parcial" | "Pagada" | "Cancelada";
  enlaceCorreo?: string;
}

export interface CobroOC {
  _id: string;
  facturaId: string;
  numeroOrdenPago: string;
  fecha: string;
  importeBruto: number;
  iibb: number;
  ganancias: number;
  ivaRetenido: number;
  suss: number;
  otrosDescuentos: number;
  totalDescuentos: number;
  netoCobrado: number;
  banco?: string;
  fechaAcreditacion?: string;
  estado: "Pendiente" | "Acreditado" | "Cancelado";
  enlaceCorreo?: string;
}

export interface RetencionOC {
  _id: string;
  cobroId: string;
  tipo: "IVA" | "Ganancias" | "IIBB" | "SUSS" | "Otros";
  importe: number;
  certificado?: string;
  fecha: string;
}

export interface ExpedienteOC {
  orden: { _id: string; numero: string; cliente: string; finca?: string; fecha: string; estado: string; total: number; descripcion?: string; enlaceCorreo?: string };
  resumen: { neto: number; iva: number; total: number; tieneTrabajos?: boolean };
  trabajos: TrabajoOC[];
  facturas: FacturaOC[];
  cobros: CobroOC[];
  retenciones: RetencionOC[];
}
