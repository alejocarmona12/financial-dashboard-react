import { Router, Response } from "express";
import bcrypt from "bcryptjs";
import { Types } from "mongoose";
import User, { ROLES } from "../Models/User";
import { protect, AuthRequest, invalidarUsuario } from "../middleware/authMiddleware";
import { permitir, PERMISOS } from "../middleware/permisos";
import { responderErrorGuardado } from "../utils/httpErrors";
import { DatosInvalidosError, opcion, texto } from "../utils/validation";

// /api/usuarios — el dueño crea y administra los usuarios de su empresa.
const router = Router();
router.use(protect, permitir(PERMISOS.usuarios));

const ROLES_ASIGNABLES = ROLES.filter((r) => r !== "dueño");
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const passwordTemporal = (valor: unknown) => {
  const p = String(valor ?? "");
  if (p.length < 8) throw new DatosInvalidosError("La contraseña temporal tiene que tener al menos 8 caracteres.");
  return p;
};

const publico = (u: { _id: unknown; name: string; email: string; rol?: string; activo?: boolean; debeCambiarPassword?: boolean; empresaId?: unknown; createdAt?: Date }) => ({
  _id: u._id, name: u.name, email: u.email, rol: u.rol ?? "dueño", activo: u.activo !== false,
  debeCambiarPassword: Boolean(u.debeCambiarPassword), esDueño: !u.empresaId, createdAt: u.createdAt,
});

const delaEmpresa = async (req: AuthRequest) => {
  if (!Types.ObjectId.isValid(String(req.params.id))) return null;
  return User.findOne({ _id: req.params.id, empresaId: req.userId });
};

router.get("/", async (req: AuthRequest, res: Response) => {
  try {
    const usuarios = await User.find({ $or: [{ _id: req.userId }, { empresaId: req.userId }] }).select("name email rol activo debeCambiarPassword empresaId createdAt").sort({ createdAt: 1 }).lean();
    res.json(usuarios.map((u) => publico(u as never)));
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudieron obtener los usuarios.");
  }
});

router.post("/", async (req: AuthRequest, res: Response) => {
  try {
    const name = texto(req.body?.name, "El nombre", { max: 100 });
    const email = String(req.body?.email ?? "").trim().toLowerCase();
    if (!EMAIL.test(email)) throw new DatosInvalidosError("El correo no es válido.");
    const rol = opcion(req.body?.rol, ROLES_ASIGNABLES, "El rol");
    const password = await bcrypt.hash(passwordTemporal(req.body?.password), 10);
    if (await User.exists({ email })) throw new DatosInvalidosError("Ya hay un usuario con ese correo.");
    const u = await User.create({ name, email, password, rol, empresaId: req.userId, activo: true, debeCambiarPassword: true });
    res.status(201).json(publico(u.toObject() as never));
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo crear el usuario.");
  }
});

router.put("/:id", async (req: AuthRequest, res: Response) => {
  try {
    const u = await delaEmpresa(req);
    if (!u) return res.status(404).json({ message: "No se encontró el usuario (el dueño no se puede modificar desde acá)." });
    if (req.body?.name !== undefined) u.name = texto(req.body.name, "El nombre", { max: 100 });
    if (req.body?.rol !== undefined) u.rol = opcion(req.body.rol, ROLES_ASIGNABLES, "El rol");
    if (req.body?.activo !== undefined) u.activo = req.body.activo === true || req.body.activo === "true";
    await u.save();
    invalidarUsuario(String(u._id));
    res.json(publico(u.toObject() as never));
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo actualizar el usuario.");
  }
});

// Nueva contraseña temporal (por si se la olvidó): se le pide cambiarla al entrar.
router.post("/:id/restablecer", async (req: AuthRequest, res: Response) => {
  try {
    const u = await delaEmpresa(req);
    if (!u) return res.status(404).json({ message: "No se encontró el usuario." });
    u.password = await bcrypt.hash(passwordTemporal(req.body?.password), 10);
    u.debeCambiarPassword = true;
    await u.save();
    invalidarUsuario(String(u._id));
    res.json({ message: "Contraseña temporal actualizada." });
  } catch (error) {
    responderErrorGuardado(res, error, "No se pudo restablecer la contraseña.");
  }
});

export default router;
