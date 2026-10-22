import { Schema, model } from "mongoose";

// Trabajo de taller (tornería, mecánica agrícola, metalúrgica).
// Se cobra por ítems: mano de obra y, a veces, materiales. Puede venir de un presupuesto,
// tener OC del cliente o facturarse directo. Del personal solo se registra quién lo hizo.
export const TIPOS_TALLER = ["Tornería", "Mecánica agrícola", "Metalúrgica", "Otro"] as const;
export const ESTADOS_TALLER = ["En curso", "Terminado", "Facturado", "Cancelado"] as const;
export const CONCEPTOS_ITEM = ["Mano de obra", "Material"] as const;

const trabajoTallerSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    numero: { type: String, required: true, trim: true },
    fecha: { type: Date, required: true },
    clienteId: { type: Schema.Types.ObjectId, ref: "Cliente" },
    cliente: { type: String, required: true, trim: true },
    tipo: { type: String, enum: TIPOS_TALLER, required: true },
    descripcion: { type: String, required: true, trim: true },
    equipo: { type: String, default: "", trim: true },
    items: [
      {
        _id: false,
        concepto: { type: String, enum: CONCEPTOS_ITEM, required: true },
        descripcion: { type: String, required: true, trim: true },
        cantidad: { type: Number, required: true, min: 0 },
        unidad: { type: String, default: "", trim: true },
        precioUnitario: { type: Number, required: true, min: 0 },
        subtotal: { type: Number, required: true, min: 0 },
      },
    ],
    manoDeObra: { type: Number, required: true, min: 0 },
    materiales: { type: Number, required: true, min: 0 },
    neto: { type: Number, required: true, min: 0 },
    alicuotaIva: { type: Number, required: true, min: 0 },
    iva: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 0 },
    personas: [{ type: Schema.Types.ObjectId, ref: "Persona" }],
    estado: { type: String, enum: ESTADOS_TALLER, default: "En curso" },
    presupuestoId: { type: Schema.Types.ObjectId, ref: "Presupuesto" },
    ordenId: { type: Schema.Types.ObjectId, ref: "Orden" },
    facturaId: { type: Schema.Types.ObjectId, ref: "Factura" },
    enlaceCorreo: { type: String, default: "", trim: true },
    observaciones: { type: String, default: "", trim: true },
  },
  { timestamps: true }
);

trabajoTallerSchema.index({ userId: 1, numero: 1 }, { unique: true });
trabajoTallerSchema.index({ userId: 1, fecha: -1 });

export default model("TrabajoTaller", trabajoTallerSchema);
