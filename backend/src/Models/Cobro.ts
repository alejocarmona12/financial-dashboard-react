import { Schema, model } from "mongoose";

export const MEDIOS_PAGO = ["Transferencia", "Cheque", "Efectivo"] as const;
export const TIPOS_CHEQUE = ["E-cheq", "Físico"] as const;
// Qué pasó con cada cheque recibido. "Cambiado en financiera": se descontó y se recibió menos (el costo es gasto).
export const ESTADOS_CHEQUE = ["En cartera", "Endosado", "Cambiado en financiera", "Depositado", "Rechazado"] as const;

const chequeSchema = new Schema({
  tipo: { type: String, enum: TIPOS_CHEQUE, default: "E-cheq" },
  numero: { type: String, default: "", trim: true },
  banco: { type: String, default: "", trim: true },
  librador: { type: String, default: "", trim: true },
  fechaPago: { type: Date, required: true }, // fecha desde la que se puede cobrar
  importe: { type: Number, required: true, min: 0 },
  estado: { type: String, enum: ESTADOS_CHEQUE, default: "En cartera" },
  fechaEstado: { type: Date },
  destino: { type: String, default: "", trim: true }, // a quién se endosó o qué financiera
  importeRecibido: { type: Number, min: 0 }, // financiera: lo que se recibió
  observaciones: { type: String, default: "", trim: true },
});

// Cobro = orden de pago (OP) del cliente.
// Una OP puede pagar una o varias facturas (aplicaciones). Del bruto se descuentan
// las retenciones (documentos Retencion, uno por certificado) y otros descuentos;
// lo que queda es la transferencia al banco (netoCobrado), que es el único ingreso.
//
// Compatibilidad: los cobros cargados antes de las aplicaciones tienen ordenId y
// facturaId en el propio cobro y se leen como una aplicación única por el bruto.
const cobroSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    numeroOrdenPago: { type: String, required: true, trim: true },
    cliente: { type: String, default: "", trim: true },
    clienteId: { type: Schema.Types.ObjectId, ref: "Cliente" },
    fecha: { type: Date, required: true },
    fechaAcreditacion: { type: Date },
    estado: { type: String, enum: ["Pendiente", "Acreditado", "Cancelado"], default: "Pendiente" },
    // Cómo pagó el cliente lo neto: transferencia (al banco), cheques o efectivo.
    medioPago: { type: String, enum: MEDIOS_PAGO, default: "Transferencia" },
    cheques: { type: [chequeSchema], default: [] },
    cuentaId: { type: Schema.Types.ObjectId, ref: "CuentaBancaria" },
    banco: { type: String, default: "", trim: true },
    importeBruto: { type: Number, required: true, min: 0 },
    aplicaciones: [
      {
        _id: false,
        facturaId: { type: Schema.Types.ObjectId, ref: "Factura", required: true },
        ordenId: { type: Schema.Types.ObjectId, ref: "Orden" },
        importe: { type: Number, required: true, min: 0 },
      },
    ],
    // Totales por tipo de retención (se recalculan desde los documentos Retencion).
    iibb: { type: Number, min: 0, default: 0 },
    ganancias: { type: Number, min: 0, default: 0 },
    ivaRetenido: { type: Number, min: 0, default: 0 },
    suss: { type: Number, min: 0, default: 0 },
    otrasRetenciones: { type: Number, min: 0, default: 0 },
    otrosDescuentos: { type: Number, min: 0, default: 0 },
    totalDescuentos: { type: Number, required: true, min: 0 },
    netoCobrado: { type: Number, required: true, min: 0 },
    observaciones: { type: String, default: "", trim: true },
    // Enlace al correo (Gmail) con el comprobante de la OP y los certificados.
    enlaceCorreo: { type: String, default: "", trim: true },

    // Formato anterior (un cobro = una factura). Se conservan para no perder datos.
    ordenId: { type: Schema.Types.ObjectId, ref: "Orden", index: true },
    facturaId: { type: Schema.Types.ObjectId, ref: "Factura", index: true },
  },
  { timestamps: true }
);

cobroSchema.index({ userId: 1, numeroOrdenPago: 1 }, { unique: true });
cobroSchema.index({ userId: 1, "aplicaciones.facturaId": 1 });
cobroSchema.index({ userId: 1, "aplicaciones.ordenId": 1 });

export default model("Cobro", cobroSchema);
