import express, { Request, Response, NextFunction } from "express";
import { protect } from "../middleware/authMiddleware";
import { body } from "express-validator";

import {
  
  register,
  login,
  perfil,
  cambiarPassword,
} from "../controllers/authController";

const router = express.Router();

// Registro público de empresas nuevas: cerrado en producción (Render), abierto en la
// computadora de desarrollo. Se puede abrir a propósito con REGISTRO_PUBLICO=true.
// Los usuarios del contador y de mantenimiento los crea el dueño desde Configuración.
export const registroHabilitado = () =>
  process.env.REGISTRO_PUBLICO === "true" || (process.env.NODE_ENV !== "production" && process.env.RENDER !== "true");

const soloSiRegistroHabilitado = (_req: Request, res: Response, next: NextFunction) =>
  registroHabilitado()
    ? next()
    : res.status(403).json({ message: "El registro de cuentas nuevas está cerrado. Pedile al dueño que te cree un usuario." });

router.get("/registro", (_req, res) => res.json({ habilitado: registroHabilitado() }));

router.post(
  "/register",
  soloSiRegistroHabilitado,

  [
    body("name")
      .notEmpty()
      .withMessage("Nombre requerido"),

    body("email")
      .isEmail()
      .withMessage("Email inválido"),

    body("password")
      .isLength({ min: 6 })
      .withMessage(
        "Password mínimo 6 caracteres"
      ),
  ],

  register
);
router.post(
  "/login",

  [
    body("email")
      .isEmail()
      .withMessage("Email inválido"),

    body("password")
      .notEmpty()
      .withMessage("Password requerido"),
  ],

  login
);
router.get("/profile", protect, perfil);
router.get("/perfil", protect, perfil);
router.post("/cambiar-password", protect, cambiarPassword);

export default router;

  