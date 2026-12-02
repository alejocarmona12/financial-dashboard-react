// Permisos por rol en las pantallas. El servidor aplica las mismas reglas
// (backend/src/middleware/permisos.ts); acá solo se ocultan menús y botones.

import { guardarDatosSesion, leerDatosSesion, type DatosSesion } from "./session";

export type Rol = "dueño" | "contador" | "mantenimiento";

export const ETIQUETA_ROL: Record<Rol, string> = { dueño: "Dueño", contador: "Contador", mantenimiento: "Mantenimiento" };

type SesionGuardada = DatosSesion;

/** Sesión de esta pestaña (cada pestaña puede tener un usuario distinto). */
export const leerSesion = (): SesionGuardada => leerDatosSesion();

export const guardarSesion = (datos: { token?: string; email?: string; name?: string; rol?: Rol; debeCambiarPassword?: boolean }) => {
  // Con token nuevo es un ingreso: no se mezclan datos del usuario anterior.
  const actual = datos.token ? {} : leerSesion();
  guardarDatosSesion(datos.token ?? null, {
    email: datos.email ?? actual.email,
    name: datos.name ?? actual.name,
    rol: datos.rol ?? actual.rol ?? "dueño",
    debeCambiarPassword: datos.debeCambiarPassword ?? actual.debeCambiarPassword ?? false,
  });
};

/** Rol de la sesión. Las sesiones anteriores a los roles eran del dueño. */
export const rolActual = (): Rol => leerSesion().rol ?? "dueño";

type Modulo =
  | "dashboard" | "presupuestos" | "trabajos" | "taller" | "ordenes" | "importacion" | "facturacion" | "cobros"
  | "compras" | "impuestos" | "finanzas" | "combustible" | "mantenimiento" | "configuracion" | "usuarios"
  | "panelContador" | "panelMantenimiento" | "rentabilidad" | "banco";

const D: Rol = "dueño";
const C: Rol = "contador";
const M: Rol = "mantenimiento";

// Cada rol tiene su propio panel y su propio menú: el contador y mantenimiento
// no entran a las pantallas del dueño.
const PERMISOS: Record<Modulo, { ver: Rol[]; editar: Rol[] }> = {
  dashboard: { ver: [D], editar: [D] },
  presupuestos: { ver: [D], editar: [D] },
  trabajos: { ver: [D], editar: [D] },
  taller: { ver: [D], editar: [D] },
  ordenes: { ver: [D], editar: [D] },
  importacion: { ver: [D], editar: [D] },
  facturacion: { ver: [D, C], editar: [D, C] },
  cobros: { ver: [D, C], editar: [D, C] },
  compras: { ver: [D, C], editar: [D, C] },
  impuestos: { ver: [D, C], editar: [D, C] },
  finanzas: { ver: [D], editar: [D] },
  combustible: { ver: [D, M], editar: [D, M] },
  mantenimiento: { ver: [D, M], editar: [D, M] },
  configuracion: { ver: [D], editar: [D] },
  usuarios: { ver: [D], editar: [D] },
  panelContador: { ver: [D, C], editar: [D, C] },
  panelMantenimiento: { ver: [D, M], editar: [D, M] },
  rentabilidad: { ver: [D], editar: [D] },
  banco: { ver: [D, C], editar: [D, C] },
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
  "/impuestos": "impuestos",
  "/gastos-combustible": "combustible",
  "/mantenimiento": "mantenimiento",
  "/configuracion": "configuracion",
  "/panel-contador": "panelContador",
  "/panel-mantenimiento": "panelMantenimiento",
  "/rentabilidad": "rentabilidad",
  "/banco": "banco",
};

export const puedeVer = (modulo: Modulo, rol: Rol = rolActual()) => PERMISOS[modulo].ver.includes(rol);
export const puedeEditar = (modulo: Modulo, rol: Rol = rolActual()) => PERMISOS[modulo].editar.includes(rol);

/** Si la ruta es interna y el rol no la puede ver, devuelve false. Rutas sin módulo (404) se permiten. */
export const puedeVerRuta = (ruta: string, rol: Rol = rolActual()) => {
  const modulo = RUTAS[ruta];
  return !modulo || puedeVer(modulo, rol);
};

/** Pantalla de inicio de cada rol. */
export const inicioPara = (rol: Rol = rolActual()) =>
  rol === "mantenimiento" ? "/panel-mantenimiento" : rol === "contador" ? "/panel-contador" : "/dashboard";

/** El usuario de mantenimiento no ve totales de gasto. */
export const veImportes = (rol: Rol = rolActual()) => rol !== "mantenimiento";
