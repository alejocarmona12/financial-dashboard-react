import { Router } from "express";
import { protect } from "../middleware/authMiddleware";
import {
  obtenerDetalleFinanciero,
  obtenerResumenDashboard,
} from "../controllers/dashboardController";

const router = Router();

router.use(protect);

router.get("/financial-breakdown", obtenerDetalleFinanciero);
router.get("/", obtenerResumenDashboard);

export default router;
