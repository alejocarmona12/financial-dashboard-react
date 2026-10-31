import { Schema, model } from "mongoose";

// Comprobantes fiscales: tipos de ARCA (código oficial) que usamos para compras y ventas.
// letra A y M discriminan IVA (dan crédito fiscal); B y C no.
export interface TipoComprobante {
  codigo: number;
  nombre: string;
  letra: "A" | "B" | "C" | "M" | "";
  notaCredito: boolean;
}

export const TIPOS_COMPROBANTE: readonly TipoComprobante[] = [
  { codigo: 1, nombre: "Factura A", letra: "A", notaCredito: false },
  { codigo: 2, nombre: "Nota de Débito A", letra: "A", notaCredito: false },
  { codigo: 3, nombre: "Nota de Crédito A", letra: "A", notaCredito: true },
  { codigo: 6, nombre: "Factura B", letra: "B", notaCredito: false },
  { codigo: 7, nombre: "Nota de Débito B", letra: "B", notaCredito: false },
  { codigo: 8, nombre: "Nota de Crédito B", letra: "B", notaCredito: true },
  { codigo: 11, nombre: "Factura C", letra: "C", notaCredito: false },
  { codigo: 12, nombre: "Nota de Débito C", letra: "C", notaCredito: false },
  { codigo: 13, nombre: "Nota de Crédito C", letra: "C", notaCredito: true },
  { codigo: 51, nombre: "Factura M", letra: "M", notaCredito: false },
  { codigo: 53, nombre: "Nota de Crédito M", letra: "M", notaCredito: true },
  { codigo: 81, nombre: "Tique Factura A", letra: "A", notaCredito: false },
  { codigo: 82, nombre: "Tique Factura B", letra: "B", notaCredito: false },
  { codigo: 83, nombre: "Tique", letra: "", notaCredito: false },
  { codigo: 0, nombre: "Otro comprobante", letra: "", notaCredito: false },
];

export const DESTINOS_COMPRA = ["Gasto general", "Mantenimiento de máquina", "Combustible", "Materiales de taller", "Bien de uso"] as const;
export const ORIGENES_COMPRA = ["manual", "arca"] as const;

/** Neto gravado e IVA por alícuota (los mismos cortes que usa ARCA). */
const alicuotasSchema = new Schema(
  {
    neto0: { type: Number, default: 0 },
    neto25: { type: Number, default: 0 },
    iva25: { type: Number, default: 0 },
    neto5: { type: Number, default: 0 },
    iva5: { type: Number, default: 0 },
    neto105: { type: Number, default: 0 },
    iva105: { type: Number, default: 0 },
    neto21: { type: Number, default: 0 },
    iva21: { type: Number, default: 0 },
    neto27: { type: Number, default: 0 },
    iva27: { type: Number, default: 0 },
  },
  { _id: false }
);

// Compra (comprobante recibido). Es un registro fiscal: no mueve dinero en Finanzas.
// Los importes se guardan positivos; las notas de crédito restan en los totales.
const compraSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    fecha: { type: Date, required: true },
    tipoCodigo: { type: Number, required: true },
    tipo: { type: String, required: true, trim: true },
    letra: { type: String, default: "", trim: true },
    notaCredito: { type: Boolean, default: false },
    puntoVenta: { type: Number, required: true, min: 0 },
    numero: { type: Number, required: true, min: 0 },
    // Ticket sin número impreso: se guarda con un número interno único y se muestra "s/n".
    sinNumero: { type: Boolean, default: false },
    cae: { type: String, default: "", trim: true },
    proveedorId: { type: Schema.Types.ObjectId, ref: "Proveedor", index: true },
    proveedorCuit: { type: String, default: "", trim: true },
    proveedorNombre: { type: String, required: true, trim: true },
    alicuotas: { type: alicuotasSchema, default: () => ({}) },
    netoGravado: { type: Number, default: 0 },
    noGravado: { type: Number, default: 0 },
    exento: { type: Number, default: 0 },
    totalIva: { type: Number, default: 0 },
    // "Otros tributos" de ARCA. ARCA no distingue percepción de IVA o de IIBB: se clasifica a mano.
    otrosTributos: { type: Number, default: 0 },
    // Parte del total que ARCA no detalla en ninguna columna (en tiques de combustible suelen ser
    // los impuestos al combustible). No da crédito fiscal; en Ganancias cuenta como gasto.
    otrosConceptos: { type: Number, default: 0 },
    percepcionIva: { type: Number, default: 0 },
    percepcionIibb: { type: Number, default: 0 },
    total: { type: Number, required: true },
    destino: { type: String, enum: DESTINOS_COMPRA, default: "Gasto general" },
    maquinaId: { type: Schema.Types.ObjectId, ref: "Maquina" },
    descripcion: { type: String, default: "", trim: true },
    origen: { type: String, enum: ORIGENES_COMPRA, default: "manual" },
    enlaceCorreo: { type: String, default: "", trim: true },
    observaciones: { type: String, default: "", trim: true },
  },
  { timestamps: true }
);

// Un comprobante es único por emisor + tipo + punto de venta + número.
// Sin CUIT (tiques, comprobantes informales) el control se hace por nombre en el servicio.
compraSchema.index(
  { userId: 1, proveedorCuit: 1, tipoCodigo: 1, puntoVenta: 1, numero: 1 },
  { unique: true, partialFilterExpression: { proveedorCuit: { $type: "string", $gt: "" } } }
);
compraSchema.index({ userId: 1, fecha: -1 });

export default model("Compra", compraSchema);
export { alicuotasSchema };
