import { Schema, model } from "mongoose";
import { alicuotasSchema } from "./Compra";

// Comprobante emitido según ARCA ("Mis Comprobantes Emitidos"). Es el registro fiscal de ventas
// para el libro IVA. No genera deuda de cobro: la factura operativa (con sus cobros) es Factura,
// y se vincula por número cuando existe.
const comprobanteEmitidoSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    fecha: { type: Date, required: true },
    tipoCodigo: { type: Number, required: true },
    tipo: { type: String, required: true, trim: true },
    letra: { type: String, default: "", trim: true },
    notaCredito: { type: Boolean, default: false },
    puntoVenta: { type: Number, required: true, min: 0 },
    numero: { type: Number, required: true, min: 0 },
    cae: { type: String, default: "", trim: true },
    clienteCuit: { type: String, default: "", trim: true },
    clienteNombre: { type: String, required: true, trim: true },
    alicuotas: { type: alicuotasSchema, default: () => ({}) },
    netoGravado: { type: Number, default: 0 },
    noGravado: { type: Number, default: 0 },
    exento: { type: Number, default: 0 },
    totalIva: { type: Number, default: 0 },
    otrosTributos: { type: Number, default: 0 },
    // Parte del total que ARCA no detalla en ninguna columna (en tiques de combustible suelen ser
    // los impuestos al combustible). No da crédito fiscal; en Ganancias cuenta como gasto.
    otrosConceptos: { type: Number, default: 0 },
    total: { type: Number, required: true },
    facturaId: { type: Schema.Types.ObjectId, ref: "Factura", index: true },
  },
  { timestamps: true }
);

comprobanteEmitidoSchema.index({ userId: 1, tipoCodigo: 1, puntoVenta: 1, numero: 1 }, { unique: true });
comprobanteEmitidoSchema.index({ userId: 1, fecha: -1 });

export default model("ComprobanteEmitido", comprobanteEmitidoSchema);
