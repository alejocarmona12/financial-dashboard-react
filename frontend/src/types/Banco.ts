// Resúmenes del banco (backend/src/services/resumenBancoService.ts).
export type CategoriaMovimiento =
  | "impuestoCheque" | "retencionIibb" | "impuestoAfip" | "sueldos" | "combustible" | "cobro" | "gastoBancario"
  | "prestamo" | "seguro" | "tarjeta" | "retiro" | "transferencia" | "compra" | "otroIngreso" | "otroEgreso";

export const ETIQUETA_CATEGORIA: Record<CategoriaMovimiento, string> = {
  impuestoCheque: "Impuesto al cheque",
  retencionIibb: "Retención IIBB (banco)",
  impuestoAfip: "Pago a AFIP/ARCA",
  sueldos: "Sueldos",
  combustible: "Combustible",
  cobro: "Cobro de cliente",
  gastoBancario: "Comisiones e intereses",
  prestamo: "Préstamo",
  seguro: "Seguros",
  tarjeta: "Tarjeta de crédito",
  retiro: "Retiro de efectivo",
  transferencia: "Transferencia enviada",
  compra: "Compras con débito",
  otroIngreso: "Otro ingreso",
  otroEgreso: "Otro egreso",
};

export interface MovimientoBancario {
  _id?: string;
  fecha: string;
  referencia: string;
  causal: string;
  concepto: string;
  importe: number;
  saldo?: number;
  categoria: CategoriaMovimiento;
  subtipo: string;
  contraparte: string;
  cobroId?: string;
}

export interface AnalisisResumen {
  banco: string;
  cuenta: { _id: string; descripcion: string } | null;
  numeroCuenta: string;
  titular: string;
  cuitTitular: string;
  desde: string;
  hasta: string;
  total: number;
  nuevos: number;
  repetidos: number;
  porCategoria: Array<{ categoria: CategoriaMovimiento; cantidad: number; importe: number }>;
  movimientos: MovimientoBancario[];
  avisos: string[];
}

export interface ResultadoImportacion {
  desde: string;
  hasta: string;
  total: number;
  nuevos: number;
  repetidos: number;
  cobrosVinculados: number;
  cargasVinculadas: number;
}

export interface CargaPropuesta {
  tipo: "camioneta" | "tractor" | "maquina";
  equipo: string;
  maquinaId?: string;
  importe: number;
  litros: number;
  observaciones: string;
}

export interface CombustiblePendiente {
  movimientoId: string;
  fecha: string;
  concepto: string;
  referencia: string;
  importe: number;
  propuesta: { estacion: string; precioLitro: number; cargas: CargaPropuesta[] } | null;
}

export interface ResumenBanco {
  anio: number;
  desde: string | null;
  hasta: string | null;
  cantidad: number;
  mesesFaltantes: string[];
  porMes: Array<{ mes: string; categoria: CategoriaMovimiento; subtipo: string; importe: number; cantidad: number }>;
  cobrosSinOrden: Array<{ _id: string; fecha: string; concepto: string; contraparte: string; importe: number }>;
  combustiblePendiente: CombustiblePendiente[];
}
