import { Router } from "express";
import { protect } from "../middleware/authMiddleware";
import { validarIdParam } from "../utils/validation";
import { actualizarFactura, borrarFactura, crearFactura, listarFacturacion } from "../controllers/facturaController";

const router = Router();

router.use(protect);
router.param("id", validarIdParam);

router.get("/", listarFacturacion);
// Facturas con o sin orden de compra (las del expediente siguen en /api/ordenes/:id/facturas).
router.post("/", crearFactura);
router.put("/:id", actualizarFactura);
router.delete("/:id", borrarFactura);

export default router;
