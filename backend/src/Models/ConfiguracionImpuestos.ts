import { Schema, model } from "mongoose";

// Datos que carga el contador para los cálculos de impuestos (uno por empresa).
// Nada de esto se inventa: si no está cargado, el sistema lo informa y no calcula esa parte.
const configuracionImpuestosSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    // IVA: período desde el que se arrastran saldos y saldos a favor al inicio de ese período
    // (los de la última declaración jurada presentada).
    ivaPeriodoInicio: { type: String, default: "", trim: true }, // "AAAA-MM"
    ivaSaldoTecnicoInicial: { type: Number, default: 0, min: 0 },
    ivaSaldoLibreInicial: { type: Number, default: 0, min: 0 },
    // Ingresos Brutos Tucumán: alícuota en % (vacía = no se calcula el impuesto).
    iibbAlicuota: { type: Number, min: 0, max: 100 },
    observaciones: { type: String, default: "", trim: true },
  },
  { timestamps: true }
);

export default model("ConfiguracionImpuestos", configuracionImpuestosSchema);
