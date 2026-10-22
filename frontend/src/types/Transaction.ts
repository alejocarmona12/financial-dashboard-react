export interface Transaction {
  _id?: string;

  title: string;

  amount: number;

  type: "income" | "expense";

  category: string;

  description: string;

  date: string;

  hasIVA: boolean;

  /** Compras: dónde se compró. */
  proveedor?: string;

  /** Número de la factura del proveedor. */
  comprobante?: string;

  /** Correo (Gmail) con el PDF del comprobante. */
  enlaceCorreo?: string;

  sourceType?: "manual" | "orden" | "combustible" | "cobro" | "mantenimiento";
}

export type NewTransaction = Omit<Transaction, "_id">;
