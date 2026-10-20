import { Mail } from "lucide-react";
import styles from "./ui.module.css";

/** Abre en otra pestaña el correo (Gmail) donde llegó el PDF del documento. */
export default function EnlaceCorreo({ url, documento, texto }: { url?: string | null; documento: string; texto?: string }) {
  if (!url) return null;
  return (
    <a className={styles.enlaceCorreo} href={url} target="_blank" rel="noopener noreferrer" title={`Abrir el correo de ${documento}`} aria-label={`Abrir el correo de ${documento} (se abre en otra pestaña)`}>
      <Mail size={16} aria-hidden="true" />
      {texto && <span>{texto}</span>}
    </a>
  );
}

/** Texto de ayuda para los campos de link al correo. */
export const AYUDA_ENLACE_CORREO = "Abrí el correo en Gmail y copiá la dirección de la barra del navegador. El PDF queda en tu correo; no se sube al sistema.";
