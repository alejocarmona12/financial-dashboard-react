import { Router } from "express";
import upload from "../middleware/upload";
import { protect } from "../middleware/authMiddleware";
import { validarIdParam } from "../utils/validation";

import {
  crearOrden,
  obtenerOrdenes,
  actualizarOrden,
  subirFactura,
  eliminarOrden,
  descargarDocumentoOrden,
} from "../controllers/ordenController";
import {
  actualizarCobro,
  actualizarFactura,
  actualizarRetencion,
  actualizarTrabajo,
  crearCobro,
  crearFactura,
  crearRetencion,
  crearTrabajo,
  eliminarCobro,
  eliminarFactura,
  eliminarRetencion,
  eliminarTrabajo,
  obtenerExpedienteOrden,
} from "../controllers/ordenWorkflowController";

const router = Router();

router.use(protect);
// Un id mal formado responde 404 en lugar de un error interno.
router.param("id", validarIdParam);
router.param("trabajoId", validarIdParam);
router.param("facturaId", validarIdParam);
router.param("cobroId", validarIdParam);
router.param("retencionId", validarIdParam);

// Obtener todas las órdenes
router.get("/", obtenerOrdenes);
router.get("/:id/expediente", obtenerExpedienteOrden);
router.get("/:id/documentos/:tipo", descargarDocumentoOrden);
router.post("/:id/trabajos", crearTrabajo);
router.put("/:id/trabajos/:trabajoId", actualizarTrabajo);
router.delete("/:id/trabajos/:trabajoId", eliminarTrabajo);
router.post("/:id/facturas", crearFactura);
router.put("/:id/facturas/:facturaId", actualizarFactura);
router.delete("/:id/facturas/:facturaId", eliminarFactura);
router.post("/:id/cobros", crearCobro);
router.put("/:id/cobros/:cobroId", actualizarCobro);
router.delete("/:id/cobros/:cobroId", eliminarCobro);
router.post("/:id/cobros/:cobroId/retenciones", crearRetencion);
router.put("/:id/cobros/:cobroId/retenciones/:retencionId", actualizarRetencion);
router.delete("/:id/cobros/:cobroId/retenciones/:retencionId", eliminarRetencion);

// Crear una orden
router.post(
  "/",
  upload.fields([
    { name: "archivo", maxCount: 1 },
    { name: "factura", maxCount: 1 },
  ]),
  crearOrden
);

// Actualizar datos de la orden
router.put(
  "/:id",
  upload.fields([
    { name: "archivo", maxCount: 1 },
  ]),
  actualizarOrden
);

// Subir factura
router.put(
  "/:id/factura",
  upload.fields([
    { name: "factura", maxCount: 1 },
  ]),
  subirFactura
);

// Eliminar orden
router.delete("/:id", eliminarOrden);

export default router;
