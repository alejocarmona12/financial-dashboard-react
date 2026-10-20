import type { ReactNode } from "react";
import styles from "./ui.module.css";

interface CardProps {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  /** Sin padding interno, para tablas que ocupan todo el ancho. */
  flush?: boolean;
  className?: string;
  children?: ReactNode;
  as?: "section" | "article" | "div";
}

export default function Card({ title, subtitle, actions, flush = false, className, children, as: Tag = "section" }: CardProps) {
  return (
    <Tag className={`${styles.card} ${flush ? styles.cardFlush : ""} ${className ?? ""}`}>
      {(title || actions) && (
        <div className={styles.cardHeader}>
          <div>
            {title && <h2 className={styles.cardTitle}>{title}</h2>}
            {subtitle && <p className={styles.cardSubtitle}>{subtitle}</p>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </Tag>
  );
}
