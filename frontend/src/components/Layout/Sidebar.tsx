import {
  Banknote,
  BarChart3,
  ClipboardList,
  Cog,
  CreditCard,
  FileText,
  KeyRound,
  Landmark,
  Fuel,
  Gauge,
  LayoutDashboard,
  LogOut,
  PiggyBank,
  ReceiptText,
  ShoppingCart,
  SlidersHorizontal,
  Tractor,
  TrendingDown,
  Wrench,
  X,
  type LucideIcon,
} from "lucide-react";
import { NavLink, useNavigate } from "react-router-dom";
import styles from "./Sidebar.module.css";
import { clearSession } from "../../utils/session";
import { ETIQUETA_ROL, inicioPara, leerSesion, puedeVerRuta, rolActual, type Rol } from "../../utils/permisos";

interface NavItem {
  label: string;
  Icon: LucideIcon;
  to?: string;
  /** Módulos que todavía no existen: se muestran deshabilitados, sin pantalla vacía. */
  soon?: boolean;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

// Menú del dueño. El orden sigue el ciclo del negocio: presupuesto → trabajo → OC → factura → cobro.
const gruposDuenio: NavGroup[] = [
  {
    label: "Comercial",
    items: [
      { label: "Presupuestos", to: "/presupuestos", Icon: ClipboardList },
      { label: "Trabajos máquinas", to: "/trabajos", Icon: Tractor },
      { label: "Trabajos taller", to: "/taller", Icon: Wrench },
      { label: "Órdenes de compra", to: "/ordenes-compra", Icon: FileText },
    ],
  },
  {
    label: "Facturación y cobranza",
    items: [
      { label: "Facturación", to: "/facturacion", Icon: ReceiptText },
      { label: "Cobros", to: "/cobros", Icon: CreditCard },
    ],
  },
  {
    label: "Finanzas",
    items: [
      { label: "Ingresos", to: "/ingresos", Icon: BarChart3 },
      { label: "Gastos", to: "/gastos", Icon: TrendingDown },
      { label: "Rentabilidad", to: "/rentabilidad", Icon: PiggyBank },
      { label: "Compras e IVA", to: "/compras", Icon: ShoppingCart },
      { label: "Impuestos", to: "/impuestos", Icon: Landmark },
      { label: "Banco", to: "/banco", Icon: Banknote },
      { label: "Combustible", to: "/gastos-combustible", Icon: Fuel },
      { label: "Mantenimiento", to: "/mantenimiento", Icon: Cog },
    ],
  },
];

// Menú propio del contador: solo lo fiscal.
const gruposContador: NavGroup[] = [
  { label: "Inicio", items: [{ label: "Panel del contador", to: "/panel-contador", Icon: Gauge }] },
  {
    label: "Impuestos",
    items: [
      { label: "Compras e IVA", to: "/compras", Icon: ShoppingCart },
      { label: "IVA y Ganancias", to: "/impuestos", Icon: Landmark },
      { label: "Banco", to: "/banco", Icon: Banknote },
    ],
  },
  {
    label: "Ventas",
    items: [
      { label: "Facturas", to: "/facturacion", Icon: ReceiptText },
      { label: "Cobros y retenciones", to: "/cobros", Icon: CreditCard },
    ],
  },
];

// Menú propio de mantenimiento: máquinas y combustible, sin finanzas.
const gruposMantenimiento: NavGroup[] = [
  { label: "Inicio", items: [{ label: "Panel de mantenimiento", to: "/panel-mantenimiento", Icon: Gauge }] },
  {
    label: "Máquinas",
    items: [
      { label: "Mantenimientos", to: "/mantenimiento", Icon: Cog },
      { label: "Combustible", to: "/gastos-combustible", Icon: Fuel },
    ],
  },
];

const MENU: Record<Rol, { grupos: NavGroup[]; subtitulo: string }> = {
  dueño: { grupos: gruposDuenio, subtitulo: "Poda y servicios" },
  contador: { grupos: gruposContador, subtitulo: "Panel del contador" },
  mantenimiento: { grupos: gruposMantenimiento, subtitulo: "Panel de mantenimiento" },
};

const readUser = () => {
  try {
    const data = leerSesion();
    const display = data.name?.trim() || data.email?.split("@")[0] || "Usuario";
    const initials = display
      .split(/[\s._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("");
    return { display, email: data.email ?? "", initials: initials || "U" };
  } catch {
    return { display: "Usuario", email: "", initials: "U" };
  }
};

interface SidebarProps {
  open: boolean;
  onClose: () => void;
}

export default function Sidebar({ open, onClose }: SidebarProps) {
  const navigate = useNavigate();
  const user = readUser();
  const rol = rolActual();
  const inicio = inicioPara(rol);
  // Cada rol tiene su propio menú (y por seguridad se filtra igual por permisos).
  const menu = MENU[rol];
  const gruposVisibles = menu.grupos
    .map((g) => ({ ...g, items: g.items.filter((i) => !i.to || puedeVerRuta(i.to, rol)) }))
    .filter((g) => g.items.length > 0);

  const logout = () => {
    clearSession();
    navigate("/", { replace: true });
  };

  const linkClass = ({ isActive }: { isActive: boolean }) => `${styles.link} ${isActive ? styles.active : ""}`;

  const renderItem = ({ label, to, Icon, soon }: NavItem) =>
    soon || !to ? (
      <span key={label} className={`${styles.link} ${styles.disabled}`} aria-disabled="true" title="Disponible próximamente">
        <Icon size={18} aria-hidden="true" />
        <span className={styles.label}>{label}</span>
        <span className={styles.soon}>Pronto</span>
      </span>
    ) : (
      <NavLink key={label} to={to} className={linkClass} onClick={onClose}>
        <Icon size={18} aria-hidden="true" />
        <span className={styles.label}>{label}</span>
      </NavLink>
    );

  return (
    <>
      <div className={`${styles.backdrop} ${open ? styles.backdropVisible : ""}`} onClick={onClose} aria-hidden="true" />
      <aside id="menu-principal" className={`${styles.sidebar} ${open ? styles.open : ""}`} aria-label="Menú principal">
        <div className={styles.brandRow}>
          <NavLink to={inicio} className={styles.brand} onClick={onClose}>
            <img src="/logo-isotipo.png" alt="" className={styles.logo} width={40} height={40} />
            <span className={styles.brandText}>
              <span className={styles.brandName}>Ledesma</span>
              <span className={styles.brandTag}>{menu.subtitulo}</span>
            </span>
          </NavLink>
          <button type="button" className={styles.closeButton} onClick={onClose} aria-label="Cerrar menú">
            <X size={20} />
          </button>
        </div>

        <nav className={styles.navigation} aria-label="Navegación principal">
          {rol === "dueño" && (
            <NavLink to="/dashboard" className={linkClass} onClick={onClose}>
              <LayoutDashboard size={18} aria-hidden="true" />
              <span className={styles.label}>Centro de Control</span>
            </NavLink>
          )}

          {gruposVisibles.map((group) => (
            <div key={group.label} className={styles.group}>
              <span className={styles.caption}>{group.label}</span>
              {group.items.map(renderItem)}
            </div>
          ))}
        </nav>

        <div className={styles.footer}>
          {rol === "dueño" && renderItem({ label: "Configuración", to: "/configuracion", Icon: SlidersHorizontal })}
          <div className={styles.user}>
            <span className={styles.avatar} aria-hidden="true">{user.initials}</span>
            <span className={styles.userText}>
              <span className={styles.userName}>{user.display}</span>
              <span className={styles.userEmail}>{ETIQUETA_ROL[rol]}{user.email ? ` · ${user.email}` : ""}</span>
            </span>
            <button className={styles.logout} type="button" onClick={() => { onClose(); navigate("/cambiar-password"); }} aria-label="Cambiar contraseña" title="Cambiar contraseña">
              <KeyRound size={18} />
            </button>
            <button className={styles.logout} type="button" onClick={logout} aria-label="Cerrar sesión" title="Cerrar sesión">
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
