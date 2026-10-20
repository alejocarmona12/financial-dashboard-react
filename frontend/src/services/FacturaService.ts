import api from "./Api";

export interface FacturaListado {
  id: string;
  /** "orden": orden facturada por el circuito anterior, sin documento de factura ni detalle de IVA. */
  origen: "factura" | "orden";
  numero: string | null;
  fecha: string;
  cliente: string;
  ordenId?: string;
  ordenNumero: string | null;
  observaciones?: string;
  enlaceCorreo?: string;
  neto: number | null;
  iva: number | null;
  total: number;
  cobradoBruto: number;
  cobradoNeto: number;
  descuentos: number;
  cobros: number;
  saldo: number;
  /** Fecha en que se espera la acreditación (factura + plazo de cobro). */
  cobroEsperado?: string;
  /** Días de atraso del cobro (0 si no venció o no tiene saldo). */
  diasAtraso?: number;
  estado: "Pendiente" | "Parcial" | "Pagada" | "Cancelada";
}

export const obtenerFacturacion = async (): Promise<FacturaListado[]> =>
  (await api.get<FacturaListado[]>("/facturas")).data;
