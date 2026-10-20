import { Schema, model } from "mongoose";

// Trabajo realizado. Es el mismo registro que se ve en la pestaña "Trabajos"
// del expediente de una orden y en el módulo Trabajos: se carga una sola vez.
// - Con orden de compra (ordenId), suma al total de esa orden.
// - Sin orden: trabajo hecho que todavía espera la OC del cliente.
// Los campos de fecha, finca, labor, máquina y equipo se agregaron para el módulo
// Trabajos; los registros anteriores no los tienen y siguen funcionando igual.
const detalleOrdenCompraSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    ordenId: { type: Schema.Types.ObjectId, ref: "Orden", index: true },
    tipoTrabajo: { type: String, required: true, trim: true },
    laterales: { type: Number, min: 0, default: 0 },
    techo: { type: Number, min: 0, default: 0 },
    cantidadPlantas: { type: Number, required: true, min: 0 },
    precioUnitario: { type: Number, required: true, min: 0 },
    alicuotaIva: { type: Number, required: true, min: 0, default: 10.5 },
    neto: { type: Number, required: true, min: 0 },
    iva: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 0 },
    observaciones: { type: String, default: "", trim: true },

    // Parte diario (módulo Trabajos)
    fecha: { type: Date },
    clienteId: { type: Schema.Types.ObjectId, ref: "Cliente" },
    fincaId: { type: Schema.Types.ObjectId, ref: "Finca" },
    laborId: { type: Schema.Types.ObjectId, ref: "TipoLabor" },
    maquinaId: { type: Schema.Types.ObjectId, ref: "Maquina" },
    /** Pago por planta a cada integrante, tomado de la labor vigente a la fecha. Null = sin tarifa definida. */
    pagoPorPlanta: { type: Number, min: 0, default: null },
    /** Cada integrante cobra plantas × pagoPorPlanta. */
    equipo: [
      {
        _id: false,
        personaId: { type: Schema.Types.ObjectId, ref: "Persona", required: true },
        importe: { type: Number, min: 0, default: null },
      },
    ],
    costoPersonal: { type: Number, min: 0, default: null },
  },
  { timestamps: true }
);

detalleOrdenCompraSchema.index({ userId: 1, ordenId: 1 });
detalleOrdenCompraSchema.index({ userId: 1, fecha: -1 });

export default model("DetalleOrdenCompra", detalleOrdenCompraSchema);
