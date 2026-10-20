import { Router } from "express";
import {
  clientesRouter,
  cuentasRouter,
  empresaRouter,
  fincasRouter,
  laboresRouter,
  maquinasRouter,
  personasRouter,
  retencionesRouter,
} from "../controllers/configuracionController";

// /api/configuracion/...
const router = Router();

router.use("/empresa", empresaRouter);
router.use("/clientes", clientesRouter);
router.use("/fincas", fincasRouter);
router.use("/labores", laboresRouter);
router.use("/personas", personasRouter);
router.use("/maquinas", maquinasRouter);
router.use("/cuentas", cuentasRouter);
router.use("/retenciones", retencionesRouter);

export default router;
