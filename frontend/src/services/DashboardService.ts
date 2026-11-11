import api from "./Api";
import type { FinancialRecord } from "../types/FinancialRecord";

export interface DashboardSummary {
  summary: {
    balance: number;
    ingresos: number;
    gastos: number;
    gananciaPerdida: number;
    facturado: number;
    cobrado: number;
    pendienteCobro: number;
    ocAbiertas: number;
    combustible: number;
    litrosCombustible: number;
    presupuestosActivos: number;
    presupuestosAceptados: number;
    presupuestosEnviados: number;
    presupuestosVencidos: number;
  };
  period: { month: number | "all" | "year"; year: number };
  /** false cuando el usuario todavía no cargó ningún dato en el sistema. */
  hasData: boolean;
  documentosPendientesCobro: number;
  cycle: Array<{ key: string; label: string; cantidad: number; importe: number; ruta: string }>;
  fuel: { total: number; litros: number; cargas: number; porTipo: Array<{ tipo: string; total: number; litros: number }> };
  attention: AttentionItem[];
  charts: { financialByMonth: Array<{ month: number; income: number; expense: number; balance: number }> };
  recentActivity: Array<{ id: string; title: string; type: "income" | "expense"; amount: number; category: string; date: string; source: string }>;
  facturasPendientes: number;
  ordenesPendientes: number;
  combustibleMes: number;
  cobradoMes: number;
  ingresos: number;
  gastos: number;
  balance: number;
  gananciaOPerdida: number;
  ordenesCobradas: number;
  litrosConsumidos: number;
  oc: {
    totalOC: number;
    totalFacturado: number;
    totalCobrado: number;
    pendienteCobro: number;
    totalRetenciones: number;
    iva105: number;
    ordenesPago: number;
    pendientes: number;
    facturadas: number;
    cobradas: number;
  };
}

export interface AttentionItem {
  tipo: "oc_pendiente" | "oc_facturada_sin_cobro" | "factura_pendiente" | "cobro_pendiente" | "presupuesto_enviado" | "impuestos" | "banco";
  titulo: string;
  detalle: string;
  prioridad: "alta" | "media" | "baja";
  importe?: number;
  fecha?: string;
  id: string;
  ruta: string;
}

export const obtenerResumenDashboard = async (
  month: string,
  year?: number
): Promise<DashboardSummary> => {
  const response = await api.get<DashboardSummary>("/dashboard", {
    params: { month, year },
  });

  return response.data;
};

export const obtenerDetalleFinanciero = async (): Promise<FinancialRecord[]> => {
  const response = await api.get<FinancialRecord[]>("/dashboard/financial-breakdown");
  return response.data;
};

/** Ventas y compras de ARCA, IVA, Ganancias y rentabilidad del período (año y, opcional, mes). */
export interface ResumenFiscal {
  anio: number;
  mes: number | null;
  hayDatos: boolean;
  ventas: { neto: number; cantidad: number };
  compras: { gasto: number; cantidad: number };
  resultadoFacturado: number;
  iva: { etiqueta: string; aPagar: number; aFavorAlCierre: number; provisorio: boolean };
  ganancias: { faltanDatos: boolean; gananciaNeta: number; impuesto: number | null; saldo: number | null };
  rentabilidad: { ingresos: number; margen: number; margenPorcentaje: number | null; mejor: { nombre: string; margen: number } | null; peor: { nombre: string; margen: number } | null };
  mensual: Array<{ mes: number; ventas: number; compras: number; provisorio: boolean }>;
  avisos: Array<{ id: string; titulo: string; detalle: string; ruta: string; prioridad: "alta" | "media" }>;
}

export const obtenerResumenFiscal = async (anio: number, mes?: number) =>
  (await api.get<ResumenFiscal>("/dashboard/fiscal", { params: { anio, ...(mes ? { mes } : {}) } })).data;

/** Caja real según los resúmenes del banco importados (backend: cajaBanco). */
export interface TipoCaja { categoria: string; etiqueta: string; importe: number }
export type CajaBanco =
  | { hayDatos: false; anio: number; mes: number | null }
  | {
      hayDatos: true;
      anio: number;
      mes: number | null;
      desde: string;
      hasta: string;
      cantidad: number;
      entradas: number;
      salidas: number;
      neto: number;
      saldoInicial: number | null;
      saldoFinal: number | null;
      entradasPorTipo: TipoCaja[];
      salidasPorTipo: TipoCaja[];
      porMes: Array<{ mes: number; entradas: number; salidas: number; saldoFinal: number | null; conDatos: boolean }>;
      mesesSinDatos: number[];
      saldosIncompletos: boolean;
      cobrosSinOrden: { cantidad: number; importe: number };
      /** Cobrado en efectivo en el período (no pasa por el banco). */
      efectivoCobrado: { importe: number; cantidad: number };
      /** Cheques recibidos que todavía no se usaron (endosar, cambiar o depositar). */
      chequesEnCartera: { importe: number; cantidad: number };
    };

export const obtenerCajaBanco = async (anio: number, mes?: number) =>
  (await api.get<CajaBanco>("/dashboard/caja", { params: { anio, ...(mes ? { mes } : {}) } })).data;

/** Números del menú: pendientes de revisar en el año (solo el dueño). */
export const obtenerContadores = async () => (await api.get<{ cobros: number; compras: number }>("/dashboard/contadores")).data;
