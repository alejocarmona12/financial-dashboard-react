import { Schema, model } from "mongoose";

// Mantenimiento de una máquina: repuestos, reparaciones y services.
// Su importe se registra como gasto en Finanzas (sourceType "mantenimiento").
export const TIPOS_MANTENIMIENTO = ["Preventivo", "Reparación", "Repuestos", "Otro"] as const;

const mantenimientoSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    fecha: { type: Date, required: true },
    maquinaId: { type: Schema.Types.ObjectId, ref: "Maquina", required: true, index: true },
    tipo: { type: String, enum: TIPOS_MANTENIMIENTO, required: true },
    descripcion: { type: String, required: true, trim: true },
    horasUso: { type: Number, min: 0 },
    proveedor: { type: String, default: "", trim: true },
    comprobante: { type: String, default: "", trim: true },
    importe: { type: Number, required: true, min: 0 },
    hasIVA: { type: Boolean, default: false },
    personas: [{ type: Schema.Types.ObjectId, ref: "Persona" }],
    enlaceCorreo: { type: String, default: "", trim: true },
    observaciones: { type: String, default: "", trim: true },
  },
  { timestamps: true }
);

mantenimientoSchema.index({ userId: 1, fecha: -1 });

export default model("Mantenimiento", mantenimientoSchema);
