import { Schema, model } from "mongoose";

// Registro de cada pregunta al asistente: qué consultó, cuántos tokens usó y qué respondió.
// Sirve para ver por qué contestó lo que contestó y cuánto se gasta.
const consultaAsistenteSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true }, // empresa
    usuarioId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    usuarioNombre: { type: String, default: "" },
    rol: { type: String, default: "" },
    modelo: { type: String, default: "" },
    pregunta: { type: String, default: "" },
    pasos: [
      {
        _id: false,
        herramienta: String,
        parametros: Schema.Types.Mixed,
        ok: Boolean,
        ms: Number,
      },
    ],
    tokensEntrada: { type: Number, default: 0 },
    tokensSalida: { type: Number, default: 0 },
    respuesta: { type: String, default: "" },
    borradores: { type: Number, default: 0 },
    error: { type: String, default: "" },
    ms: { type: Number, default: 0 },
  },
  { timestamps: true }
);

consultaAsistenteSchema.index({ userId: 1, createdAt: -1 });

export default model("ConsultaAsistente", consultaAsistenteSchema);
