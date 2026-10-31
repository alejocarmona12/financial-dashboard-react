import { Schema, model } from "mongoose";

// Bien de uso (máquinas, equipos, vehículos, herramientas grandes) para la amortización en Ganancias.
// Amortización lineal: valor de origen / años de vida útil. El año de alta se amortiza completo
// y el año de baja no se amortiza (criterio habitual; el contador puede ajustar con "otros gastos").
const bienDeUsoSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    descripcion: { type: String, required: true, trim: true },
    maquinaId: { type: Schema.Types.ObjectId, ref: "Maquina" },
    compraId: { type: Schema.Types.ObjectId, ref: "Compra" },
    fechaAlta: { type: Date, required: true },
    valorOrigen: { type: Number, required: true, min: 0 },
    vidaUtilAnios: { type: Number, required: true, min: 1, max: 50 },
    fechaBaja: { type: Date },
    observaciones: { type: String, default: "", trim: true },
  },
  { timestamps: true }
);

bienDeUsoSchema.index({ userId: 1, fechaAlta: 1 });

export default model("BienDeUso", bienDeUsoSchema);
