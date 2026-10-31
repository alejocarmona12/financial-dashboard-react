import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import User, { type Rol } from "../Models/User";
import { contexto } from "../utils/contexto";
import generateToken from "../utils/generateToken";

interface JwtPayload {
  id: string;
  iat?: number;
}

/** Cada cuánto se entrega un token nuevo a quien está usando el sistema (sesión deslizante). */
const RENOVAR_CADA_MS = 12 * 60 * 60 * 1000;
export const CABECERA_TOKEN_NUEVO = "X-Nuevo-Token";

export interface AuthRequest extends Request {
  /**
   * Cuenta de la EMPRESA (la del dueño). Todos los datos se guardan y se filtran con este id,
   * así el contador y mantenimiento trabajan sobre los mismos datos que el dueño.
   */
  userId?: string;
  /** Usuario que inició sesión (puede ser el dueño, el contador o mantenimiento). */
  authUserId?: string;
  rol?: Rol;
  nombreUsuario?: string;
}

interface UsuarioSesion {
  id: string;
  empresaId: string;
  rol: Rol;
  nombre: string;
  activo: boolean;
  debeCambiarPassword: boolean;
}

// Pequeña caché para no consultar la base en cada pedido. Se invalida al editar un usuario.
const cache = new Map<string, { usuario: UsuarioSesion | null; vence: number }>();
const TTL = 30_000;

export const invalidarUsuario = (id: string) => cache.delete(String(id));

export const obtenerUsuarioSesion = async (id: string): Promise<UsuarioSesion | null> => {
  const guardado = cache.get(id);
  if (guardado && guardado.vence > Date.now()) return guardado.usuario;
  const u = await User.findById(id).select("name rol empresaId activo debeCambiarPassword").lean<{ _id: unknown; name: string; rol?: Rol; empresaId?: unknown; activo?: boolean; debeCambiarPassword?: boolean }>();
  const usuario = u
    ? {
        id: String(u._id),
        empresaId: String(u.empresaId ?? u._id),
        rol: u.rol ?? "dueño",
        nombre: u.name,
        activo: u.activo !== false,
        debeCambiarPassword: Boolean(u.debeCambiarPassword),
      }
    : null;
  cache.set(id, { usuario, vence: Date.now() + TTL });
  return usuario;
};

// Rutas que se pueden usar con una contraseña temporal (para poder cambiarla).
const PERMITIDAS_CON_TEMPORAL = ["/api/auth/cambiar-password", "/api/auth/perfil"];

export const protect = async (req: AuthRequest, res: Response, next: NextFunction) => {
  // Ya validado en este mismo pedido (el middleware se monta en el servidor y en cada router).
  if (req.authUserId) return next();
  try {
    const header = req.headers.authorization;
    if (!header) return res.status(401).json({ message: "No autorizado" });
    const decoded = jwt.verify(header.split(" ")[1], process.env.JWT_SECRET as string) as JwtPayload;
    const usuario = await obtenerUsuarioSesion(decoded.id);
    if (!usuario) return res.status(401).json({ message: "Token inválido" });
    if (!usuario.activo) return res.status(401).json({ message: "Tu usuario está desactivado. Consultá con el dueño de la empresa." });
    if (usuario.debeCambiarPassword && !PERMITIDAS_CON_TEMPORAL.includes(req.originalUrl.split("?")[0])) {
      return res.status(403).json({ message: "Tenés que cambiar la contraseña temporal antes de seguir.", codigo: "CAMBIAR_PASSWORD" });
    }
    // Sesión deslizante: si el token tiene más de 12 h, se manda uno nuevo en la respuesta.
    if (decoded.iat && Date.now() - decoded.iat * 1000 > RENOVAR_CADA_MS) res.setHeader(CABECERA_TOKEN_NUEVO, generateToken(usuario.id));
    req.authUserId = usuario.id;
    req.userId = usuario.empresaId;
    req.rol = usuario.rol;
    req.nombreUsuario = usuario.nombre;
    contexto.run({ usuarioId: usuario.id, nombre: usuario.nombre }, () => next());
  } catch {
    res.status(401).json({ message: "Token inválido" });
  }
};
