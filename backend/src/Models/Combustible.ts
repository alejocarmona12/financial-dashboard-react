import { Schema, model } from "mongoose";

const CombustibleSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    fecha: {
      type: Date,
      required: true,
    },

    tipo: {
      type: String,
      enum: ["camioneta", "tractor", "maquina"],
      required: true,
    },

    equipo: {
      type: String,
      required: true,
      trim: true,
    },

    operador: {
      type: String,
      required: true,
      trim: true,
    },

    litros: {
      type: Number,
      required: true,
      min: 0,
    },

    precioLitro: {
      type: Number,
      required: true,
      min: 0,
    },

    total: {
      type: Number,
      required: true,
      min: 0,
    },

    observaciones: {
      type: String,
      default: "",
      trim: true,
    },

    // Máquina a la que se cargó (opcional): se usa para la rentabilidad por máquina.
    maquinaId: { type: Schema.Types.ObjectId, ref: "Maquina", index: true },

    // Pago del banco del que sale la carga (importación del resumen). Un pago puede repartirse en varias cargas.
    movimientoBancarioId: { type: Schema.Types.ObjectId, ref: "MovimientoBancario", index: true },
  },
  {
    timestamps: true,
  }
);

export default model(
  "Combustible",
  CombustibleSchema
);
