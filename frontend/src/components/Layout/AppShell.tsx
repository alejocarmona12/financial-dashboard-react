import { useEffect, useRef, useState } from "react";
import { Menu } from "lucide-react";
import { Link, Outlet, useLocation } from "react-router-dom";
import Sidebar from "./Sidebar";
import styles from "./AppShell.module.css";

export default function AppShell() {
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const mainRef = useRef<HTMLElement>(null);
  const firstRender = useRef(true);

  // Al cambiar de pantalla: cierra el menú del celular, vuelve arriba y lleva el
  // foco al contenido (así los lectores de pantalla anuncian la página nueva).
  useEffect(() => {
    setMenuOpen(false);
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    window.scrollTo({ top: 0 });
    mainRef.current?.focus({ preventScroll: true });
  }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [menuOpen]);

  return (
    <div className={styles.shell}>
      <a href="#contenido" className={styles.skipLink}>Saltar al contenido</a>
      <Sidebar open={menuOpen} onClose={() => setMenuOpen(false)} />

      <div className={styles.main}>
        <header className={styles.topbar}>
          <button
            type="button"
            className={styles.menuButton}
            onClick={() => setMenuOpen(true)}
            aria-label="Abrir menú"
            aria-expanded={menuOpen}
            aria-controls="menu-principal"
          >
            <Menu size={22} />
          </button>
          <Link to="/dashboard" className={styles.topbarBrand}>
            <img src="/logo-isotipo.png" alt="" width={30} height={30} />
            <span>Ledesma</span>
          </Link>
        </header>

        <main id="contenido" ref={mainRef} tabIndex={-1} className={styles.content}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
