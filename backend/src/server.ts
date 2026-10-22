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
import cobroRoutes from "./controllers/cobroController";
import tallerRoutes from "./controllers/tallerController";
import mantenimientoRoutes from "./controllers/mantenimientoController";


dotenv.config();

const app = express();   

// 1. CONFIGURACIÓN BASE DE CORS
app.use(
  cors({
    origin: "*", // Permite el acceso libre desde tu dominio de Netlify
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true,
  })
);

// 2. FUNCIÓN DE MIDDLEWARE TRADICIONAL PARA RESPONDER A PREFLIGHT (Solución definitiva para Express 5)
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.header("Access-Control-Allow-Headers", "Content-Type, Authorization");
  
  // Si la petición es un chequeo previo (OPTIONS), respondemos directo con un estado 200 sin pasar por el enrutador
  if (req.method === "OPTIONS") {
    res.sendStatus(200);
    return;
  }
  next();
});

app.use(express.json());
// Los PDFs ya no se sirven públicamente: se descargan desde rutas protegidas
// que verifican que el archivo pertenezca al usuario autenticado.
app.use("/api/auth", authRoutes);
app.use("/api/transactions", transactionRoutes);
app.use("/api/ordenes", ordenRoutes);
app.use("/api/combustible", combustibleRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/presupuestos", presupuestoRoutes);
app.use("/api/facturas", facturaRoutes);
app.use("/api/configuracion", configuracionRoutes);
app.use("/api/trabajos", trabajoRoutes);
app.use("/api/importacion", importacionRoutes);
app.use("/api/cobros", cobroRoutes);
app.use("/api/taller", tallerRoutes);
app.use("/api/mantenimientos", mantenimientoRoutes);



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
