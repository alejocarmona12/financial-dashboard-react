export type EstadoOrden =
  | "Pendiente"
  | "Facturada"
  | "Cobrada"
  | "Cancelada";

export interface Orden {
  _id?: string;

  numero: string;

  cliente: string;

  finca?: string;

  fecha: string;

  estado: EstadoOrden;

  total: number;

  descripcion: string;

  /** Enlace al correo (Gmail) donde llegó el PDF de la OC. */
  enlaceCorreo?: string;

  
  archivo?: File | string | null;

  factura?: File | string | null;

  fechaFactura?: string;

  fechaCobro?: string;

  createdAt?: string;

  updatedAt?: string;
}
