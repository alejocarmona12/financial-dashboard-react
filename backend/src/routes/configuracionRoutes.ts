import { Router } from "express";
import { permitir, PERMISOS } from "../middleware/permisos";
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

// Mantenimiento solo ve máquinas y personal; el resto (precios, clientes, cuentas) no.
const general = permitir(PERMISOS.configuracion);
const maquinas = permitir(PERMISOS.configuracionMaquinas);

router.use("/empresa", general, empresaRouter);
router.use("/clientes", general, clientesRouter);
router.use("/fincas", general, fincasRouter);
router.use("/labores", general, laboresRouter);
router.use("/personas", maquinas, personasRouter);
router.use("/maquinas", maquinas, maquinasRouter);
router.use("/cuentas", general, cuentasRouter);
router.use("/retenciones", general, retencionesRouter);

export default router;
