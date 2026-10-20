import styles from "./ui.module.css";

/** Marcador de carga: líneas grises animadas mientras llegan los datos. */
export default function Skeleton({ lines = 3, label = "Cargando…" }: { lines?: number; label?: string }) {
  return (
    <div className={styles.skeleton} role="status" aria-live="polite">
      <span className="visually-hidden">{label}</span>
      {Array.from({ length: lines }, (_, index) => (
        <span key={index} className={styles.skeletonLine} style={{ width: `${100 - (index % 3) * 18}%` }} />
      ))}
    </div>
  );
}
