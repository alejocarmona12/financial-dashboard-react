export type EstadoPresupuesto = "Borrador" | "Enviado" | "Aceptado" | "Rechazado" | "Vencido";

export interface Presupuesto {
  _id: string;
  numero: string;
  cliente: string;
  finca: string;
  fecha: string;
  vigencia: string;
  total: number;
  estado: EstadoPresupuesto;
  descripcion: string;
  observaciones: string;
  createdAt: string;
  updatedAt: string;
}

export type PresupuestoInput = Omit<Presupuesto, "_id" | "createdAt" | "updatedAt" | "estado"> & { estado?: EstadoPresupuesto };
