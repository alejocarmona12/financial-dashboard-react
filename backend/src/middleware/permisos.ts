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

/** Mapa de permisos de toda la aplicación (un solo lugar). */
export const PERMISOS = {
  finanzas: { lectura: [D, C], escritura: [D, C] }, // movimientos de ingresos y gastos
  dashboard: { lectura: [D, C], escritura: [D] },
  ordenes: { lectura: [D, C], escritura: [D] },
  presupuestos: { lectura: [D, C], escritura: [D] },
  trabajos: { lectura: [D, C], escritura: [D] },
  taller: { lectura: [D, C], escritura: [D] },
  facturas: { lectura: [D, C], escritura: [D, C] },
  cobros: { lectura: [D, C], escritura: [D, C] },
  compras: { lectura: [D, C], escritura: [D, C] }, // compras, proveedores y comprobantes de ARCA
  importacion: { lectura: [D], escritura: [D] },
  combustible: { lectura: [D, C, M], escritura: [D, M] },
  mantenimiento: { lectura: [D, C, M], escritura: [D, M] },
  configuracion: { lectura: [D, C], escritura: [D] },
  // Mantenimiento solo necesita ver las máquinas y el personal para cargar sus registros.
  configuracionMaquinas: { lectura: [D, C, M], escritura: [D] },
  usuarios: { lectura: [D], escritura: [D] },
} satisfies Record<string, Regla>;
