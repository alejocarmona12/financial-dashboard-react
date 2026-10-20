import { Router } from "express";
import { protect } from "../middleware/authMiddleware";
import { validarIdParam } from "../utils/validation";

import {
  obtenerCargas,
  obtenerCarga,
  crearCarga,
  actualizarCarga,
  eliminarCarga,
} from "../controllers/CombustibleController";

const router = Router();

router.use(protect);
// Un id mal formado responde 404 en lugar de un error interno.
router.param("id", validarIdParam);

// Obtener todas las cargas
router.get("/", obtenerCargas);

// Obtener una carga por ID
router.get("/:id", obtenerCarga);

// Crear una carga
router.post("/", crearCarga);

// Actualizar una carga
router.put("/:id", actualizarCarga);

// Eliminar una carga
router.delete("/:id", eliminarCarga);

export default router;
