import { Router } from "express";
import { protect } from "../middleware/authMiddleware";
import { validarIdParam } from "../utils/validation";

import {
  obtenerTransacciones,
  crearTransaccion,
  actualizarTransaccion,
  eliminarTransaccion,
} from "../controllers/transactionController";

const router = Router();

router.use(protect);
// Un id mal formado responde 404 en lugar de un error interno.
router.param("id", validarIdParam);

// Obtener todas las transacciones
router.get("/", obtenerTransacciones);

// Crear una nueva transacción
router.post("/", crearTransaccion);

// Actualizar una transacción
router.put("/:id", actualizarTransaccion);

// Eliminar una transacción
router.delete("/:id", eliminarTransaccion);

export default router;
