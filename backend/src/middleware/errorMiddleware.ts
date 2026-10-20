import { Request, Response, NextFunction } from "express";
import multer from "multer";

const errorMiddleware = (
  err: any,
  _req: Request,
  res: Response,
  _next: NextFunction
) => {
  if (err instanceof multer.MulterError) {
    const message =
      err.code === "LIMIT_FILE_SIZE"
        ? "El archivo supera el tamaño máximo permitido (10 MB)."
        : "No se pudo procesar el archivo enviado.";
    return res.status(400).json({ message });
  }

  if (err?.message === "Solo se permiten archivos PDF") {
    return res.status(400).json({ message: err.message });
  }

  console.error(err);

  res.status(500).json({
    message: "Error del servidor",
  });
};

export default errorMiddleware;
