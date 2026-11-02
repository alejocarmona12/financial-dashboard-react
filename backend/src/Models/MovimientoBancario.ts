import { Schema, model } from "mongoose";

// Movimiento de una cuenta bancaria, tomado del resumen del banco. Es la fuente de:
// impuesto al cheque (Ley 25.413), retenciones de IIBB bancarias, y el control de cobros y combustible.
// No genera gastos ni ingresos en Finanzas: eso lo hacen los cobros y las cargas a los que se vincula.
export const CATEGORIAS_MOVIMIENTO = [
  "impuestoCheque", // DBCR 25413 (sobre débitos y créditos)
  "retencionIibb", // retenciones de Ingresos Brutos que hace el banco (SIRCREB)
  "impuestoAfip", // pagos a AFIP/ARCA (VEP, débito automático)
  "sueldos", // pago de remuneraciones
  "combustible", // estaciones de servicio
  "cobro", // transferencias recibidas de clientes
  "gastoBancario", // comisiones, IVA del banco, intereses de descubierto, sellos
  "prestamo",
  "seguro",
  "tarjeta",
  "retiro", // retiros de efectivo
  "transferencia", // transferencias enviadas
  "compra", // compras con débito / Mercado Pago
  "otroIngreso",
  "otroEgreso",
] as const;
export type CategoriaMovimiento = (typeof CATEGORIAS_MOVIMIENTO)[number];

const movimientoBancarioSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    cuentaId: { type: Schema.Types.ObjectId, ref: "CuentaBancaria", required: true, index: true },
    fecha: { type: Date, required: true },
    referencia: { type: String, required: true, trim: true },
    causal: { type: String, default: "", trim: true },
    concepto: { type: String, required: true, trim: true },
    importe: { type: Number, required: true }, // negativo = débito
    saldo: { type: Number },
    categoria: { type: String, enum: CATEGORIAS_MOVIMIENTO, required: true },
    /** Para el impuesto al cheque: "debito" o "credito". */
    subtipo: { type: String, default: "", trim: true },
    /** CUIT o nombre de la contraparte, cuando el concepto lo trae. */
    contraparte: { type: String, default: "", trim: true },
    cobroId: { type: Schema.Types.ObjectId, ref: "Cobro", index: true },
    archivo: { type: String, default: "", trim: true },
  },
  { timestamps: true }
);

// El mismo movimiento puede venir en dos resúmenes que se superponen: se guarda una sola vez.
movimientoBancarioSchema.index({ userId: 1, cuentaId: 1, fecha: 1, referencia: 1, importe: 1 }, { unique: true });
movimientoBancarioSchema.index({ userId: 1, fecha: -1 });
movimientoBancarioSchema.index({ userId: 1, categoria: 1, fecha: 1 });

export default model("MovimientoBancario", movimientoBancarioSchema);
