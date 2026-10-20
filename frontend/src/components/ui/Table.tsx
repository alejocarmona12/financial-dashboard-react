import type { ReactNode } from "react";
import styles from "./ui.module.css";

interface TableProps {
  /** Encabezados. Usá align "right" para importes. */
  columns: Array<{ label: string; align?: "right"; srOnly?: boolean }>;
  children: ReactNode;
  /** Ancho mínimo antes de habilitar el scroll horizontal en pantallas medianas. */
  minWidth?: number;
  /** En celular, cada fila se muestra como tarjeta (requiere data-label en cada celda). */
  responsive?: boolean;
  caption?: string;
}

export default function Table({ columns, children, minWidth = 640, responsive = true, caption }: TableProps) {
  return (
    <div className={styles.tableWrap}>
      <table className={`${styles.table} ${responsive ? styles.responsive : ""}`} style={{ minWidth }}>
        {caption && <caption className="visually-hidden">{caption}</caption>}
        <thead>
          <tr>
            {columns.map((column, index) => (
              <th key={`${column.label}-${index}`} scope="col" className={column.align === "right" ? styles.alignRight : undefined}>
                {column.srOnly ? <span className="visually-hidden">{column.label}</span> : column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
