import { Response, NextFunction } from "express";
import type { AuthRequest } from "./authMiddleware";
import type { Rol } from "../Models/User";

// Permisos por módulo: quién puede consultar (GET) y quién puede cargar/editar/borrar.
// Se aplica en el servidor: aunque alguien llame a la API directamente, no puede saltearlos.
export interface Regla {
  lectura: readonly Rol[];
  escritura: readonly Rol[];
}

export const permitir = (regla: Regla) => (req: AuthRequest, res: Response, next: NextFunction) => {
  const esLectura = req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS";
  const roles = esLectura ? regla.lectura : regla.escritura;
  if (req.rol && roles.includes(req.rol)) return next();
  return res.status(403).json({
    message: esLectura ? "Tu usuario no tiene acceso a esta sección." : "Tu usuario puede consultar esta sección, pero no modificarla.",
  });
};

const D = "dueño" as const;
const C = "contador" as const;
const M = "mantenimiento" as const;

/** Mapa de permisos de toda la aplicación (un solo lugar).
 *  El contador y mantenimiento tienen su propio panel: no acceden a las pantallas del dueño.
 *  El contador conserva la lectura de órdenes y catálogos porque las facturas y los cobros los usan. */
export const PERMISOS = {
  finanzas: { lectura: [D], escritura: [D] }, // movimientos de ingresos y gastos (caja del dueño)
  dashboard: { lectura: [D], escritura: [D] },
  rentabilidad: { lectura: [D], escritura: [D] }, // margen por máquina y por finca
  ordenes: { lectura: [D, C], escritura: [D] }, // el contador las consulta al vincular facturas y cobros
  presupuestos: { lectura: [D], escritura: [D] },
  trabajos: { lectura: [D], escritura: [D] },
  taller: { lectura: [D], escritura: [D] },
  facturas: { lectura: [D, C], escritura: [D, C] },
  cobros: { lectura: [D, C], escritura: [D, C] },
  compras: { lectura: [D, C], escritura: [D, C] }, // compras, proveedores y comprobantes de ARCA
  impuestos: { lectura: [D, C], escritura: [D, C] }, // posición de IVA, IIBB y datos del contador
  importacion: { lectura: [D], escritura: [D] },
  banco: { lectura: [D, C], escritura: [D, C] }, // resúmenes del banco: impuesto al cheque, retenciones, control de cobros
  combustible: { lectura: [D, M], escritura: [D, M] },
  mantenimiento: { lectura: [D, M], escritura: [D, M] },
  configuracion: { lectura: [D, C], escritura: [D] }, // el contador lee clientes, cuentas y tipos de retención
  // Mantenimiento solo necesita ver las máquinas y el personal para cargar sus registros.
  configuracionMaquinas: { lectura: [D, C, M], escritura: [D] },
  usuarios: { lectura: [D], escritura: [D] },
} satisfies Record<string, Regla>;
