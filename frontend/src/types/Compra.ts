// Compras (comprobantes recibidos), proveedores y comprobantes emitidos según ARCA.
export interface TipoComprobante {
  codigo: number;
  nombre: string;
  letra: "A" | "B" | "C" | "M" | "";
}

// Mismos códigos que ARCA (backend/src/Models/Compra.ts).
export const TIPOS_COMPROBANTE: TipoComprobante[] = [
  { codigo: 1, nombre: "Factura A", letra: "A" },
  { codigo: 2, nombre: "Nota de Débito A", letra: "A" },
  { codigo: 3, nombre: "Nota de Crédito A", letra: "A" },
  { codigo: 6, nombre: "Factura B", letra: "B" },
  { codigo: 7, nombre: "Nota de Débito B", letra: "B" },
  { codigo: 8, nombre: "Nota de Crédito B", letra: "B" },
  { codigo: 11, nombre: "Factura C", letra: "C" },
  { codigo: 12, nombre: "Nota de Débito C", letra: "C" },
  { codigo: 13, nombre: "Nota de Crédito C", letra: "C" },
  { codigo: 51, nombre: "Factura M", letra: "M" },
  { codigo: 53, nombre: "Nota de Crédito M", letra: "M" },
  { codigo: 81, nombre: "Tique Factura A", letra: "A" },
  { codigo: 82, nombre: "Tique Factura B", letra: "B" },
  { codigo: 83, nombre: "Tique", letra: "" },
  { codigo: 0, nombre: "Otro comprobante", letra: "" },
];

export const DESTINOS_COMPRA = ["Gasto general", "Mantenimiento de máquina", "Combustible", "Materiales de taller", "Bien de uso"] as const;
export type DestinoCompra = (typeof DESTINOS_COMPRA)[number];

export const discriminaIva = (letra: string) => letra === "A" || letra === "M";

export const CAMPOS_ALICUOTA = ["neto0", "neto25", "iva25", "neto5", "iva5", "neto105", "iva105", "neto21", "iva21", "neto27", "iva27"] as const;
export type Alicuotas = Record<(typeof CAMPOS_ALICUOTA)[number], number>;

interface ComprobanteBase {
  _id: string;
  fecha: string;
  tipoCodigo: number;
  tipo: string;
  letra: string;
  notaCredito: boolean;
  puntoVenta: number;
  numero: number;
  cae: string;
  alicuotas: Alicuotas;
  netoGravado: number;
  noGravado: number;
  exento: number;
  totalIva: number;
  otrosTributos: number;
  /** Parte del total que ARCA no detalla (impuestos al combustible en tiques). */
  otrosConceptos?: number;
  total: number;
}

export interface Compra extends ComprobanteBase {
  proveedorId?: string;
  proveedorCuit: string;
  proveedorNombre: string;
  percepcionIva: number;
  percepcionIibb: number;
  destino: DestinoCompra;
  maquinaId?: string;
  descripcion: string;
  origen: "manual" | "arca";
  /** Ticket sin número impreso (se muestra "s/n"). */
  sinNumero?: boolean;
  enlaceCorreo: string;
  observaciones: string;
  creadoPorNombre?: string;
}

export interface ComprobanteEmitido extends ComprobanteBase {
  clienteCuit: string;
  clienteNombre: string;
  facturaId?: { _id: string; numero: string } | null;
}

export interface TotalesCompras {
  cantidad: number;
  netoGravado: number;
  noGravado: number;
  exento: number;
  totalIva: number;
  creditoFiscal: number;
  otrosTributos: number;
  otrosConceptos: number;
  percepcionIva: number;
  percepcionIibb: number;
  sinClasificar: number;
  total: number;
}

export interface TotalesEmitidos {
  cantidad: number;
  netoGravado: number;
  noGravado: number;
  exento: number;
  debitoFiscal: number;
  otrosTributos: number;
  total: number;
}

export interface Proveedor {
  _id: string;
  cuit: string;
  razonSocial: string;
  cantidad: number;
  total: number;
  ultima: string | null;
}

type Monto = number | "";
export interface CompraInput {
  fecha: string;
  tipoCodigo: number | "";
  puntoVenta: Monto;
  numero: Monto;
  cae: string;
  proveedorCuit: string;
  proveedorNombre: string;
  alicuotas: Record<(typeof CAMPOS_ALICUOTA)[number], Monto>;
  noGravado: Monto;
  exento: Monto;
  otrosTributos: Monto;
  percepcionIva: Monto;
  percepcionIibb: Monto;
  total: Monto;
  destino: DestinoCompra;
  maquinaId: string;
  descripcion: string;
  enlaceCorreo: string;
  observaciones: string;
}

export interface FilaArca {
  fila: number;
  estado: "nuevo" | "existe" | "error";
  motivo?: string;
  fecha: string;
  tipo: string;
  letra: string;
  notaCredito: boolean;
  puntoVenta: number;
  numero: number;
  cuit: string;
  nombre: string;
  netoGravado: number;
  totalIva: number;
  otrosTributos: number;
  total: number;
  facturaNumero?: string;
  advertencia?: string;
}

export interface PlanArca {
  tipoArchivo: "recibidos" | "emitidos";
  anios: number[];
  desde: string;
  hasta: string;
  cuitArchivo: string;
  advertencias: string[];
  filas: FilaArca[];
  resumen: {
    total: number;
    nuevos: number;
    existentes: number;
    errores: number;
    proveedoresNuevos: number;
    vinculadas: number;
    netoNuevo: number;
    ivaNuevo: number;
    creditoFiscalNuevo: number;
    otrosTributosNuevo: number;
    totalNuevo: number;
  };
}

export interface EstadoArca {
  ultimaImportacion: string | null;
  diasDesdeImportacion: number | null;
  comprasHasta: string | null;
  ventasHasta: string | null;
  vencida: boolean;
  diasAviso: number;
}
