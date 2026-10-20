import { Schema, model } from "mongoose";

// Factura emitida. Tiene sus propios importes (puede ser parcial respecto de la OC)
// y la OC es opcional: hay facturas que se emiten antes de vincularlas.
// El estado (Pendiente / Parcial / Pagada) se calcula a partir de los cobros acreditados.
const facturaSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    ordenId: { type: Schema.Types.ObjectId, ref: "Orden", index: true },
    numero: { type: String, required: true, trim: true },
    fecha: { type: Date, required: true },
    cliente: { type: String, required: true, trim: true },
    clienteId: { type: Schema.Types.ObjectId, ref: "Cliente" },
    neto: { type: Number, required: true, min: 0 },
    iva: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 0 },
    estado: { type: String, enum: ["Pendiente", "Parcial", "Pagada", "Cancelada"], default: "Pendiente" },
    observaciones: { type: String, default: "", trim: true },
    // Enlace al correo (Gmail) con el PDF de la factura. El PDF no se sube al servidor.
    enlaceCorreo: { type: String, default: "", trim: true },
  },
  { timestamps: true }
);

facturaSchema.index({ userId: 1, numero: 1 }, { unique: true });
facturaSchema.index({ userId: 1, ordenId: 1 });

export default model("Factura", facturaSchema);
