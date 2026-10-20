export interface TrabajoPlan {
  fila: number;
  finca: string;
  labor: string;
  plantas: number;
  precioUnitario: number;
  neto: number;
  iva: number;
  total: number;
  observaciones: string;
}

export interface OrdenPlan {
  numero: string;
  fecha: string;
  cliente: string;
  finca: string;
  descripcion: string;
  total: number;
  totalPlanilla: number | null;
  accion: "crear" | "existe" | "error";
  errores: string[];
  avisos: string[];
  trabajos: TrabajoPlan[];
}

export interface FacturaPlan {
  fila: number;
  numero: string;
  fecha: string;
  cliente: string;
  ocNumero: string;
  neto: number;
  iva: number;
  total: number;
  estadoPlanilla: string;
  accion: "crear" | "existe" | "error";
  errores: string[];
  avisos: string[];
}

export interface CobroPlan {
  fila: number;
  numeroOrdenPago: string;
  fecha: string;
  cliente: string;
  facturas: string[];
  bruto: number;
  aplicaciones: Array<{ factura: string; importe: number }>;
  retenciones: Array<{ tipo: string; importe: number; certificado: string; factura: string }>;
  transferencia: number;
  cuenta: string;
  accion: "crear" | "existe" | "error";
  errores: string[];
  avisos: string[];
}

export interface PlanImportacion {
  ordenes: OrdenPlan[];
  cobranza: { facturas: FacturaPlan[]; cobros: CobroPlan[]; avisos: string[] } | null;
  resumen: { crear: number; existentes: number; conError: number; trabajos: number; total: number };
  hojasNoImportadas: string[];
  avisosGenerales: string[];
}

export interface ResultadoImportacion {
  creadas: string[];
  fallidas: Array<{ numero: string; motivo: string }>;
}
