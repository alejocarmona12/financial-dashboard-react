import { Request, Response } from "express";
import bcrypt from "bcryptjs";

import generateToken from "../utils/generateToken";
import { validationResult } from "express-validator";

import User from "../Models/User";
import { AuthRequest, invalidarUsuario } from "../middleware/authMiddleware";

// REGISTER
export const register = async ( 
  req: Request,
  res: Response
) => {
  const errors = validationResult(req);

if (!errors.isEmpty()) {
  return res.status(400).json({
    errors: errors.array(),
  });
}
  try {
    const { name, email, password } =
      req.body;

    const userExists =
      await User.findOne({ email });

    if (userExists) {
      return res.status(400).json({
        message: "Usuario ya existe",
      });
    }

    const hashedPassword =
      await bcrypt.hash(password, 10);

    const user = await User.create({
      name,
      email,
      password: hashedPassword,
      rol: "dueño",
    });

    res.status(201).json({
      _id: user._id,
      name: user.name,
      email: user.email,
      rol: "dueño",
      debeCambiarPassword: false,
      token: generateToken(
        user._id.toString()
      ),
    });
  } catch (error) {
    console.log(error);

    res.status(500).json({
      message: "Error servidor",
    });
  }
};

// LOGIN
export const login = async (
  req: Request,
  res: Response
) => {
  try {
    const { email, password } =
      req.body;

    // El correo no distingue mayúsculas (los usuarios nuevos se guardan en minúsculas).
    const correo = String(email ?? "").trim();
    const user =
      await User.findOne({ email: correo }) ??
      await User.findOne({ email: { $regex: `^${correo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" } });

    if (!user) {
      return res.status(401).json({
        message: "Email o contraseña incorrectos.",
      });
    }

    const isMatch =
      await bcrypt.compare(
        password,
        user.password
      );

    if (!isMatch) {
      return res.status(401).json({
        message: "Email o contraseña incorrectos.",
      });
    }

    if (user.activo === false) {
      return res.status(401).json({
        message: "Tu usuario está desactivado. Consultá con el dueño de la empresa.",
      });
    }

    res.json({
      _id: user._id,
      name: user.name,
      email: user.email,
      rol: user.rol ?? "dueño",
      debeCambiarPassword: Boolean(user.debeCambiarPassword),
      token: generateToken(
        user._id.toString()
      ),
    });
  } catch (error) {
    console.log(error);

    res.status(500).json({
      message: "Error servidor",
    });
  }
};
// PERFIL de la sesión actual (rol y empresa).
export const perfil = async (req: AuthRequest, res: Response) => {
  try {
    const user = await User.findById(req.authUserId).select("name email rol empresaId debeCambiarPassword").lean<{ _id: unknown; name: string; email: string; rol?: string; empresaId?: unknown; debeCambiarPassword?: boolean }>();
    if (!user) return res.status(404).json({ message: "Usuario no encontrado." });
    const empresa = user.empresaId ? await User.findById(user.empresaId).select("name").lean<{ name: string }>() : null;
    res.json({ _id: user._id, name: user.name, email: user.email, rol: user.rol ?? "dueño", debeCambiarPassword: Boolean(user.debeCambiarPassword), empresa: empresa?.name ?? user.name });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Error servidor" });
  }
};

// CAMBIAR CONTRASEÑA (obligatorio la primera vez para usuarios creados por el dueño).
export const cambiarPassword = async (req: AuthRequest, res: Response) => {
  try {
    const actual = String(req.body?.actual ?? "");
    const nueva = String(req.body?.nueva ?? "");
    if (nueva.length < 8) return res.status(400).json({ message: "La nueva contraseña tiene que tener al menos 8 caracteres." });
    if (nueva === actual) return res.status(400).json({ message: "La nueva contraseña tiene que ser distinta de la actual." });
    const user = await User.findById(req.authUserId);
    if (!user) return res.status(404).json({ message: "Usuario no encontrado." });
    if (!(await bcrypt.compare(actual, user.password))) return res.status(400).json({ message: "La contraseña actual no es correcta." });
    user.password = await bcrypt.hash(nueva, 10);
    user.debeCambiarPassword = false;
    await user.save();
    invalidarUsuario(String(user._id));
    res.json({ message: "Contraseña actualizada." });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Error servidor" });
  }
};
