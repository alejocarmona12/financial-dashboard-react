export interface FinancialRecord {
  id: string;
  date: string;
  title: string;
  category: string;
  origin: string;
  type: "income" | "expense";
  amount: number;
  hasIVA: boolean;
  status?: string;
  /** "manual" se puede editar acá; el resto se edita desde su módulo de origen. */
  sourceType?: "manual" | "orden" | "combustible" | "cobro" | "mantenimiento";
  description?: string;
  proveedor?: string;
  comprobante?: string;
  enlaceCorreo?: string;
}
