import { useEffect, useState, type ReactNode } from "react";
import { CalendarDays } from "lucide-react";
import { listarAnios } from "../../services/CompraService";
import styles from "./SelectorAnio.module.css";

interface Props {
  anio: number;
  onChange: (anio: number) => void;
  /** Texto a la derecha (por ejemplo, qué se filtra). */
  ayuda?: string;
  /** Cambia cuando se importan comprobantes, para volver a leer los años. */
  recargar?: number;
  /** Controles extra a continuación de los años (por ejemplo, el mes). */
  children?: ReactNode;
}

/** Botones de año (2025, 2026, 2027…): los años con comprobantes más el actual. */
export default function SelectorAnio({ anio, onChange, ayuda, recargar = 0, children }: Props) {
  const actual = new Date().getFullYear();
  const [anios, setAnios] = useState<number[]>([actual - 1, actual]);

  useEffect(() => {
    listarAnios().then((lista) => lista.length && setAnios(lista)).catch(() => undefined);
  }, [recargar]);

  const visibles = [...new Set([...anios, anio])].sort((a, b) => a - b);

  return (
    <div className={styles.barra} role="group" aria-label="Año de trabajo">
      <span className={styles.etiqueta}><CalendarDays size={16} aria-hidden="true" /> Año</span>
      <div className={styles.grupo}>
        {visibles.map((a) => (
          <button key={a} type="button" className={`${styles.anio} ${a === anio ? styles.activo : ""}`} aria-pressed={a === anio} onClick={() => onChange(a)}>{a}</button>
        ))}
      </div>
      {children && <div className={styles.extra}>{children}</div>}
      {ayuda && <span className={styles.ayuda}>{ayuda}</span>}
    </div>
  );
}
