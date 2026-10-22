import { Schema, model } from "mongoose";

// Proveedor identificado por CUIT. Se crea al cargar o importar compras.
const proveedorSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    cuit: { type: String, default: "", trim: true },
    razonSocial: { type: String, required: true, trim: true },
    observaciones: { type: String, default: "", trim: true },
  },
  { timestamps: true }
);

proveedorSchema.index(
  { userId: 1, cuit: 1 },
  { unique: true, partialFilterExpression: { cuit: { $type: "string", $gt: "" } } }
);

export default model("Proveedor", proveedorSchema);
