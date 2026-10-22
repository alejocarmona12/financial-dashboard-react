import mongoose, { Schema, Document } from "mongoose";

export interface ITransaction extends Document {
  title: string;
  amount: number;
  type: "income" | "expense";
  category: string;
  description?: string;
  date: string;
  hasIVA: boolean;
  proveedor?: string;
  comprobante?: string;
  enlaceCorreo?: string;
  userId: mongoose.Types.ObjectId;
  sourceType: "manual" | "orden" | "combustible" | "cobro" | "mantenimiento";
  sourceId?: mongoose.Types.ObjectId;
}

const transactionSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },

    amount: {
      type: Number,
      required: true,
    },

    type: {
      type: String,
      enum: ["income", "expense"],
      required: true,
    },

    category: {
      type: String,
      required: true,
      trim: true,
    },

    description: {
      type: String,
      default: "",
    },

    date: {
      type: String,
      required: true,
    },

    hasIVA: {
      type: Boolean,
      default: false,
    },

    // Compras: dónde se compró y número de la factura del proveedor.
    proveedor: { type: String, default: "", trim: true },
    comprobante: { type: String, default: "", trim: true },
    // Correo (Gmail) con el PDF del comprobante; no se sube el archivo.
    enlaceCorreo: { type: String, default: "", trim: true },

    // Identifica los movimientos creados desde otro módulo para que no se
    // contabilicen otra vez al sumar órdenes o cargas de combustible.
    sourceType: {
      type: String,
      enum: ["manual", "orden", "combustible", "cobro", "mantenimiento"],
      default: "manual",
    },

    sourceId: {
      type: Schema.Types.ObjectId,
    },
  },
  {
    timestamps: true,
  }
);

transactionSchema.index(
  { userId: 1, sourceType: 1, sourceId: 1 },
  {
    unique: true,
    partialFilterExpression: { sourceId: { $exists: true } },
  }
);

export default mongoose.model<ITransaction>(
  "Transaction",
  transactionSchema
);
