import { Schema, model } from "mongoose";

// Datos de Ganancias de un período fiscal (año calendario) que carga el contador:
// escala del art. 94, deducciones personales y generales, otros gastos deducibles
// que no salen de las compras (sueldos, cargas sociales, IIBB pagado…) y pagos a cuenta.
// El sistema no inventa ninguno de estos valores: se actualizan cada año por IPC.

const tramoSchema = new Schema(
  {
    desde: { type: Number, required: true, min: 0 },
    hasta: { type: Number, min: 0 }, // vacío = sin tope (último tramo)
    fijo: { type: Number, required: true, min: 0 },
    porcentaje: { type: Number, required: true, min: 0, max: 100 },
  },
  { _id: false }
);

const conceptoSchema = new Schema(
  {
    concepto: { type: String, required: true, trim: true },
    importe: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const gananciasPeriodoSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    anio: { type: Number, required: true },
    escala: { type: [tramoSchema], default: [] },
    gananciaNoImponible: { type: Number, default: 0, min: 0 },
    deduccionEspecial: { type: Number, default: 0, min: 0 },
    cargasFamilia: { type: [conceptoSchema], default: [] },
    deduccionesGenerales: { type: [conceptoSchema], default: [] }, // aportes autónomos, obra social, seguros…
    otrosGastos: { type: [conceptoSchema], default: [] }, // gastos deducibles que no están en Compras
    anticipos: { type: [conceptoSchema], default: [] }, // anticipos pagados del período
    otrosPagosACuenta: { type: [conceptoSchema], default: [] }, // percepciones de Ganancias, saldo a favor anterior…
    // Parte del impuesto al cheque (Ley 25.413) que se toma como pago a cuenta: 33% general,
    // 100% micro y pequeñas empresas con certificado MiPyME. El resto se deduce como gasto.
    porcentajeImpuestoCheque: { type: Number, min: 0, max: 100, default: 33 },
    observaciones: { type: String, default: "", trim: true },
  },
  { timestamps: true }
);

gananciasPeriodoSchema.index({ userId: 1, anio: 1 }, { unique: true });

export default model("GananciasPeriodo", gananciasPeriodoSchema);
