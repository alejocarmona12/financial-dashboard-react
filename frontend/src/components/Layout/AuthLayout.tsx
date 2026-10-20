import { useEffect, type ReactNode } from "react";
import styles from "./AuthLayout.module.css";

interface AuthLayoutProps {
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
}

export default function AuthLayout({ title, description, children, footer }: AuthLayoutProps) {
  useEffect(() => {
    document.title = `${title} · Ledesma`;
  }, [title]);

  return (
    <div className={styles.wrapper}>
      <aside className={styles.brandPanel} aria-hidden="true">
        <div className={styles.brand}>
          <img src="/logo-isotipo.png" alt="" width={56} height={56} />
          <span>
            <strong>Ledesma</strong>
            <small>Poda y servicios</small>
          </span>
        </div>
        <p className={styles.tagline}>Órdenes, facturación, cobros y gastos de la empresa en un solo lugar.</p>
      </aside>
      <main className={styles.formPanel}>
        <div className={styles.card}>
          <div className={styles.mobileBrand}>
            <img src="/logo-isotipo.png" alt="" width={40} height={40} />
            <span>Ledesma · Gestión</span>
          </div>
          <h1 className={styles.title}>{title}</h1>
          <p className={styles.description}>{description}</p>
          {children}
          {footer && <div className={styles.footer}>{footer}</div>}
        </div>
      </main>
    </div>
  );
}
