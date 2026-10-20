import { Router } from "express";
import { protect } from "../middleware/authMiddleware";
import { validarIdParam } from "../utils/validation";
import { actualizarPresupuesto, crearPresupuesto, eliminarPresupuesto, listarPresupuestos, obtenerPresupuesto } from "../controllers/presupuestoController";

const router = Router();
router.use(protect);
// Un id mal formado responde 404 en lugar de un error interno.
router.param("id", validarIdParam);
router.get("/", listarPresupuestos);
router.get("/:id", obtenerPresupuesto);
router.post("/", crearPresupuesto);
router.put("/:id", actualizarPresupuesto);
router.delete("/:id", eliminarPresupuesto);

export default router;
