import { Schema, model } from "mongoose";

// Retención sufrida en una orden de pago (un documento por certificado).
// No es un gasto: es un saldo a favor frente al impuesto correspondiente.
export const TIPOS_RETENCION = ["IVA", "Ganancias", "IIBB", "SUSS", "Otros"] as const;

const retencionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    cobroId: { type: Schema.Types.ObjectId, ref: "Cobro", required: true, index: true },
    tipo: { type: String, enum: TIPOS_RETENCION, required: true },
    tipoRetencionId: { type: Schema.Types.ObjectId, ref: "TipoRetencion" },
    importe: { type: Number, required: true, min: 0 },
    baseImponible: { type: Number, min: 0 },
    certificado: { type: String, default: "", trim: true },
    fecha: { type: Date, required: true },
    // Factura y orden a las que corresponde (opcionales: una retención puede abarcar toda la OP).
    facturaId: { type: Schema.Types.ObjectId, ref: "Factura", index: true },
    ordenId: { type: Schema.Types.ObjectId, ref: "Orden", index: true },
  },
  { timestamps: true }
);

retencionSchema.index({ userId: 1, cobroId: 1 });
retencionSchema.index({ userId: 1, fecha: -1 });

export default model("Retencion", retencionSchema);
