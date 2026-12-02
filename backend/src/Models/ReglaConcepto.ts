import { Schema, model } from "mongoose";

// Palabras que se escriben en el concepto de las transferencias ("VAR amarok") y a qué corresponden.
// Son filas editables por el usuario, no código.
//  - destino: para qué fue el gasto (Amarok, Isuzu, Máquinas, Taller...).
//  - proveedor: a quién se le pagó (se cruza con sus facturas por CUIT).
//  - sinFactura: movimientos que no llevan factura (por ejemplo, pases entre cuentas propias).
export const TIPOS_REGLA = ["destino", "proveedor", "sinFactura"] as const;

const reglaConceptoSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    palabra: { type: String, required: true, trim: true, lowercase: true },
    tipo: { type: String, enum: TIPOS_REGLA, required: true },
    destino: { type: String, default: "", trim: true },
    proveedorCuit: { type: String, default: "", trim: true },
    proveedorNombre: { type: String, default: "", trim: true },
    nota: { type: String, default: "", trim: true },
  },
  { timestamps: true }
);

reglaConceptoSchema.index({ userId: 1, palabra: 1 }, { unique: true });

export default model("ReglaConcepto", reglaConceptoSchema);
