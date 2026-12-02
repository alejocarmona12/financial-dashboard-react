import { useEffect, useRef, useState } from "react";
import { Menu } from "lucide-react";
import { Link, Outlet, useLocation } from "react-router-dom";
import Sidebar from "./Sidebar";
import Asistente from "../asistente/Asistente";
import api from "../../services/Api";
import { guardarSesion, inicioPara, leerSesion, puedeVerRuta, type Rol } from "../../utils/permisos";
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

  // La sesión guardada en la pestaña puede quedar desactualizada (por ejemplo, si en la misma
  // pestaña se entró con otro usuario). Al abrir, se confirma con el servidor quién es y qué rol
  // tiene; si no coincide, se corrige y se lleva al inicio de ese rol.
  useEffect(() => {
    let vigente = true;
    api
      .get<{ name: string; email: string; rol: Rol; debeCambiarPassword: boolean }>("/auth/perfil")
      .then(({ data }) => {
        if (!vigente) return;
        const guardada = leerSesion();
        if (guardada.rol === data.rol && guardada.email === data.email && guardada.name === data.name) return;
        guardarSesion({ email: data.email, name: data.name, rol: data.rol, debeCambiarPassword: data.debeCambiarPassword });
        window.location.assign(puedeVerRuta(window.location.pathname, data.rol) ? window.location.pathname : inicioPara(data.rol));
      })
      .catch(() => undefined);
    return () => {
      vigente = false;
    };
  }, []);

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
        <Asistente />
      </div>
    </div>
  );
}
