import mongoose from "mongoose";

const ordenSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    numero: {
      type: String,
      required: true,
    },

    cliente: {
      type: String,
      required: true,
    },  

    finca: {
      type: String,
      default: "",
      trim: true,
    },

    fecha: {
      type: Date,
      required: true,
    },

    estado: {
      type: String,
      enum: [
        "Pendiente",
        "Facturada",
        "Cobrada",
        "Cancelada",
      ],
      default: "Pendiente",
    },

    total: {
      type: Number,
      required: true,
    },

    descripcion: {
      type: String,
    },

    // Enlace al correo (Gmail) donde llegó el PDF de la OC. El PDF no se sube al servidor.
    enlaceCorreo: {
      type: String,
      default: "",
      trim: true,
    },

    archivo: {
      type: String,
    },

    factura: {
      type: String,
    },

    fechaFactura: {
      type: Date,
    },

    fechaCobro: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

ordenSchema.index({ userId: 1, numero: 1 }, { unique: true });

export default mongoose.model(
  "Orden",
  ordenSchema
);
