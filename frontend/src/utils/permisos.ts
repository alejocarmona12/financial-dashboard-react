// Permisos por rol en las pantallas. El servidor aplica las mismas reglas
// (backend/src/middleware/permisos.ts); acá solo se ocultan menús y botones.

export type Rol = "dueño" | "contador" | "mantenimiento";

export const ETIQUETA_ROL: Record<Rol, string> = { dueño: "Dueño", contador: "Contador", mantenimiento: "Mantenimiento" };

interface SesionGuardada {
  email?: string;
  name?: string;
  rol?: Rol;
  debeCambiarPassword?: boolean;
}

export const leerSesion = (): SesionGuardada => {
  try {
    return JSON.parse(localStorage.getItem("auth") ?? "{}") as SesionGuardada;
  } catch {
    return {};
  }
};

export const guardarSesion = (datos: { token?: string; email?: string; name?: string; rol?: Rol; debeCambiarPassword?: boolean }) => {
  if (datos.token) localStorage.setItem("token", datos.token);
  const actual = leerSesion();
  localStorage.setItem("auth", JSON.stringify({ ...actual, email: datos.email ?? actual.email, name: datos.name ?? actual.name, rol: datos.rol ?? actual.rol ?? "dueño", debeCambiarPassword: datos.debeCambiarPassword ?? actual.debeCambiarPassword ?? false }));
};

/** Rol de la sesión. Las sesiones anteriores a los roles eran del dueño. */
export const rolActual = (): Rol => leerSesion().rol ?? "dueño";

type Modulo =
  | "dashboard" | "presupuestos" | "trabajos" | "taller" | "ordenes" | "importacion" | "facturacion" | "cobros"
  | "compras" | "finanzas" | "combustible" | "mantenimiento" | "configuracion" | "usuarios";

const D: Rol = "dueño";
const C: Rol = "contador";
const M: Rol = "mantenimiento";

const PERMISOS: Record<Modulo, { ver: Rol[]; editar: Rol[] }> = {
  dashboard: { ver: [D, C], editar: [D] },
  presupuestos: { ver: [D, C], editar: [D] },
  trabajos: { ver: [D, C], editar: [D] },
  taller: { ver: [D, C], editar: [D] },
  ordenes: { ver: [D, C], editar: [D] },
  importacion: { ver: [D], editar: [D] },
  facturacion: { ver: [D, C], editar: [D, C] },
  cobros: { ver: [D, C], editar: [D, C] },
  compras: { ver: [D, C], editar: [D, C] },
  finanzas: { ver: [D, C], editar: [D, C] },
  combustible: { ver: [D, C, M], editar: [D, M] },
  mantenimiento: { ver: [D, C, M], editar: [D, M] },
  configuracion: { ver: [D, C], editar: [D] },
  usuarios: { ver: [D], editar: [D] },
};

/** Ruta → módulo (para el menú y la protección de rutas). */
const RUTAS: Record<string, Modulo> = {
  "/dashboard": "dashboard",
  "/presupuestos": "presupuestos",
  "/trabajos": "trabajos",
  "/taller": "taller",
  "/ordenes-compra": "ordenes",
  "/importar": "importacion",
  "/facturacion": "facturacion",
  "/facturas": "facturacion",
  "/cobros": "cobros",
  "/ingresos": "finanzas",
  "/gastos": "finanzas",
  "/compras": "compras",
  "/gastos-combustible": "combustible",
  "/mantenimiento": "mantenimiento",
  "/configuracion": "configuracion",
};

export const puedeVer = (modulo: Modulo, rol: Rol = rolActual()) => PERMISOS[modulo].ver.includes(rol);
export const puedeEditar = (modulo: Modulo, rol: Rol = rolActual()) => PERMISOS[modulo].editar.includes(rol);

/** Si la ruta es interna y el rol no la puede ver, devuelve false. Rutas sin módulo (404) se permiten. */
export const puedeVerRuta = (ruta: string, rol: Rol = rolActual()) => {
  const modulo = RUTAS[ruta];
  return !modulo || puedeVer(modulo, rol);
};

/** Pantalla de inicio de cada rol. */
export const inicioPara = (rol: Rol = rolActual()) => (rol === "mantenimiento" ? "/mantenimiento" : "/dashboard");

/** El usuario de mantenimiento no ve totales de gasto. */
export const veImportes = (rol: Rol = rolActual()) => rol !== "mantenimiento";
