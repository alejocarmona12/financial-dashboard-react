import "./utils/auditoria"; // registro de quién carga/modifica: antes de cualquier modelo
import express from "express";
import mongoose from "mongoose";
import dotenv from "dotenv";
import cors from "cors";
import authRoutes from "./routes/authRoutes";
import errorMiddleware from "./middleware/errorMiddleware";
import ordenRoutes from "./routes/ordenRoutes"; 
import combustibleRoutes from "./routes/combustibleRoutes";
import  transactionRoutes from "./routes/transactionRoutes";
import dashboardRoutes from "./routes/dashboardRoutes";
import presupuestoRoutes from "./routes/presupuestoRoutes";
import facturaRoutes from "./routes/facturaRoutes";
import configuracionRoutes from "./routes/configuracionRoutes";
import trabajoRoutes from "./controllers/trabajoController";
import importacionRoutes from "./controllers/importacionController";
import rentabilidadRoutes from "./controllers/rentabilidadController";
import reporteRoutes from "./controllers/reporteController";
import impuestoRoutes from "./controllers/impuestoController";
import compraRoutes from "./controllers/compraController";
import cobroRoutes from "./controllers/cobroController";
import bancoRoutes from "./controllers/bancoController";
import asistenteRoutes from "./controllers/asistenteController";
import tallerRoutes from "./controllers/tallerController";
import mantenimientoRoutes from "./controllers/mantenimientoController";
import usuarioRoutes from "./controllers/usuarioController";
import { protect } from "./middleware/authMiddleware";
import { permitir, PERMISOS } from "./middleware/permisos";


dotenv.config();

const app = express();   

// 1. CONFIGURACIÓN BASE DE CORS
app.use(
  cors({
    origin: "*", // Permite el acceso libre desde tu dominio de Netlify
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    exposedHeaders: ["X-Nuevo-Token", "Content-Disposition"],
    credentials: true,
  })
);

// 2. FUNCIÓN DE MIDDLEWARE TRADICIONAL PARA RESPONDER A PREFLIGHT (Solución definitiva para Express 5)
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.header("Access-Control-Allow-Headers", "Content-Type, Authorization");
  // El navegador solo deja leer estas cabeceras si se exponen (token renovado y nombre del Excel).
  res.header("Access-Control-Expose-Headers", "X-Nuevo-Token, Content-Disposition");
  
  // Si la petición es un chequeo previo (OPTIONS), respondemos directo con un estado 200 sin pasar por el enrutador
  if (req.method === "OPTIONS") {
    res.sendStatus(200);
    return;
  }
  next();
});

app.use(express.json());
// Las respuestas de la API son de cada usuario: el navegador no las guarda en caché.
// (Con caché, una respuesta guardada de otro usuario podía traer su token renovado.)
app.use("/api", (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});
// Los PDFs ya no se sirven públicamente: se descargan desde rutas protegidas
// que verifican que el archivo pertenezca al usuario autenticado.
app.use("/api/auth", authRoutes);
app.use("/api/transactions", protect, permitir(PERMISOS.finanzas), transactionRoutes);
app.use("/api/ordenes", protect, permitir(PERMISOS.ordenes), ordenRoutes);
app.use("/api/combustible", protect, permitir(PERMISOS.combustible), combustibleRoutes);
app.use("/api/dashboard", protect, permitir(PERMISOS.dashboard), dashboardRoutes);
app.use("/api/presupuestos", protect, permitir(PERMISOS.presupuestos), presupuestoRoutes);
app.use("/api/facturas", protect, permitir(PERMISOS.facturas), facturaRoutes);
app.use("/api/configuracion", protect, configuracionRoutes); // permisos por catálogo en la ruta
app.use("/api/trabajos", protect, permitir(PERMISOS.trabajos), trabajoRoutes);
app.use("/api/importacion", protect, permitir(PERMISOS.importacion), importacionRoutes);
app.use("/api/cobros", protect, permitir(PERMISOS.cobros), cobroRoutes);
app.use("/api/banco", protect, permitir(PERMISOS.banco), bancoRoutes);
app.use("/api/compras", protect, permitir(PERMISOS.compras), compraRoutes);
app.use("/api/impuestos", protect, permitir(PERMISOS.impuestos), impuestoRoutes);
app.use("/api/reportes", protect, permitir(PERMISOS.impuestos), reporteRoutes);
app.use("/api/rentabilidad", protect, permitir(PERMISOS.rentabilidad), rentabilidadRoutes);
app.use("/api/taller", protect, permitir(PERMISOS.taller), tallerRoutes);
app.use("/api/mantenimientos", protect, permitir(PERMISOS.mantenimiento), mantenimientoRoutes);
app.use("/api/usuarios", usuarioRoutes);
app.use("/api/asistente", protect, asistenteRoutes); // cada consulta del asistente pasa por los permisos de la API



app.get("/", (_req, res) => {
  res.send("API funcionando correctamente");
});

app.use(errorMiddleware);

mongoose
  .connect(process.env.MONGO_URI as string)
  .then(() => {
    console.log("MongoDB conectado");

    app.listen(process.env.PORT, () => {
      console.log(`Servidor puerto ${process.env.PORT}`);
    });
  })
  .catch((error) => {
    console.log(error);
  });
