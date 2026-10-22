import express from "express";
import { protect } from "../middleware/authMiddleware";
import { body } from "express-validator";

import {
  
  register,
  login,
  perfil,
  cambiarPassword,
} from "../controllers/authController";

const router = express.Router();

router.post(
  "/register",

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

  