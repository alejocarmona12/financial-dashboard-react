import { Schema, model } from "mongoose";

const presupuestoSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    numero: { type: String, required: true, trim: true },
    cliente: { type: String, required: true, trim: true },
    finca: { type: String, default: "", trim: true },
    fecha: { type: Date, required: true },
    vigencia: { type: Date, required: true },
    total: { type: Number, required: true, min: 0 },
    estado: { type: String, enum: ["Borrador", "Enviado", "Aceptado", "Rechazado", "Vencido"], default: "Borrador" },
    descripcion: { type: String, required: true, trim: true },
    observaciones: { type: String, default: "", trim: true },
    // Referencias opcionales reservadas para fases posteriores.
    trabajoId: { type: Schema.Types.ObjectId, ref: "Trabajo" },
    ordenId: { type: Schema.Types.ObjectId, ref: "Orden" },
  },
  { timestamps: true }
);

presupuestoSchema.index({ userId: 1, numero: 1 }, { unique: true });
presupuestoSchema.index({ userId: 1, estado: 1, vigencia: 1 });

export default model("Presupuesto", presupuestoSchema);
