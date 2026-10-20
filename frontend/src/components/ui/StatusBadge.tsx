import styles from "./ui.module.css";
import { statusTone, type StatusTone } from "./statusTones";

interface StatusBadgeProps {
  status: string;
  /** Fuerza un tono cuando el estado no está en el mapa común. */
  tone?: StatusTone;
}

export default function StatusBadge({ status, tone }: StatusBadgeProps) {
  const resolved = tone ?? statusTone(status);
  return (
    <span className={`${styles.badge} ${styles[`badge-${resolved}`]}`}>
      <span className={styles.dot} aria-hidden="true" />
      {status}
    </span>
  );
}
