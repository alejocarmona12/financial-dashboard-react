import crypto from "crypto";
import fs from "fs";
import multer from "multer";
import path from "path";

export const UPLOADS_DIR = path.join(process.cwd(), "uploads");

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

// Configuración del almacenamiento
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOADS_DIR);
  },

  // Nombre aleatorio: no se puede adivinar ni pisar otro archivo.
  filename: (_req, _file, cb) => {
    cb(null, `${Date.now()}-${crypto.randomBytes(12).toString("hex")}.pdf`);
  },
});

// Solo aceptar PDFs
const fileFilter: multer.Options["fileFilter"] = (
  _req,
  file,
  cb
) => {
  if (file.mimetype === "application/pdf") {
    cb(null, true);
  } else {
    cb(new Error("Solo se permiten archivos PDF"));
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 10 * 1024 * 1024, files: 2 },
});

export default upload;
