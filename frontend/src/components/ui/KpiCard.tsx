import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import styles from "./ui.module.css";

export type KpiTone = "neutral" | "positive" | "negative" | "warning" | "brand" | "info";

interface KpiCardProps {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  icon?: ReactNode;
  tone?: KpiTone;
  /** Colorea el valor (por ejemplo, un resultado negativo en rojo). */
  valueTone?: "positive" | "negative";
  /** Si se indica, la tarjeta lleva al módulo con el detalle. */
  to?: string;
}

export default function KpiCard({ label, value, detail, icon, tone = "neutral", valueTone, to }: KpiCardProps) {
  const className = `${styles.kpi} ${styles[`tone-${tone}`] ?? ""}`;
  const valueClass = `${styles.kpiValue} ${valueTone === "positive" ? styles.valuePositive : valueTone === "negative" ? styles.valueNegative : ""}`;
  const content = (
    <>
      <span className={styles.kpiTop}>
        <span className={styles.kpiLabel}>{label}</span>
        {icon && <span className={styles.kpiIcon} aria-hidden="true">{icon}</span>}
      </span>
      <span className={valueClass}>{value}</span>
      {detail && <span className={styles.kpiDetail}>{tone !== "neutral" && <span className={styles.kpiDot} aria-hidden="true" />}<span>{detail}</span></span>}
    </>
  );

  return to ? <Link to={to} className={className}>{content}</Link> : <article className={className}>{content}</article>;
}
