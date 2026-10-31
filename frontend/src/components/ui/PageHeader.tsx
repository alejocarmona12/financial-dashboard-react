import { useEffect, type ReactNode } from "react";
import { Link } from "react-router-dom";
import styles from "./ui.module.css";
import { ETIQUETA_ROL, rolActual } from "../../utils/permisos";

export interface Breadcrumb {
  label: string;
  to?: string;
}

interface PageHeaderProps {
  title: string;
  description?: ReactNode;
  breadcrumbs?: Breadcrumb[];
  actions?: ReactNode;
}

export default function PageHeader({ title, description, breadcrumbs, actions }: PageHeaderProps) {
  // Título de la pestaña del navegador según la pantalla.
  useEffect(() => {
    // Fuera del dueño se aclara el perfil: así se distinguen las pestañas de cada usuario.
    const rol = rolActual();
    document.title = rol === "dueño" ? `${title} · Ledesma` : `${title} · Ledesma (${ETIQUETA_ROL[rol]})`;
  }, [title]);

  return (
    <header className={styles.pageHeader}>
      <div>
        {breadcrumbs && breadcrumbs.length > 0 && (
          <nav aria-label="Ruta">
            <ol className={styles.breadcrumbs}>
              {breadcrumbs.map((item) => (
                <li key={item.label}>{item.to ? <Link to={item.to}>{item.label}</Link> : <span aria-current="page">{item.label}</span>}</li>
              ))}
            </ol>
          </nav>
        )}
        <h1 className={styles.pageTitle}>{title}</h1>
        {description && <p className={styles.pageDescription}>{description}</p>}
      </div>
      {actions && <div className={styles.pageActions}>{actions}</div>}
    </header>
  );
}
