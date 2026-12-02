// Sesión del usuario en el navegador.
//
// Cada pestaña tiene su propia sesión (sessionStorage): se puede tener abierta la del dueño
// en una pestaña y la de mantenimiento o del contador en otra, sin que una pise a la otra.
// Además se recuerda la última sesión iniciada (localStorage) para que una pestaña nueva
// —o el navegador al volver a abrirlo— entre directo con ese usuario.

const CLAVE_TOKEN = "token";
const CLAVE_DATOS = "auth";

export interface DatosSesion {
  email?: string;
  name?: string;
  rol?: "dueño" | "contador" | "mantenimiento";
  debeCambiarPassword?: boolean;
}

const leer = (almacen: Storage, clave: string) => {
  try {
    return almacen.getItem(clave);
  } catch {
    return null;
  }
};
const escribir = (almacen: Storage, clave: string, valor: string | null) => {
  try {
    if (valor === null) almacen.removeItem(clave);
    else almacen.setItem(clave, valor);
  } catch {
    // Almacenamiento bloqueado (modo privado estricto): la sesión dura mientras la página esté abierta.
  }
};

// Al abrir la pestaña: si todavía no tiene sesión propia, toma la última sesión iniciada.
if (!leer(sessionStorage, CLAVE_TOKEN)) {
  const token = leer(localStorage, CLAVE_TOKEN);
  if (token) {
    escribir(sessionStorage, CLAVE_TOKEN, token);
    escribir(sessionStorage, CLAVE_DATOS, leer(localStorage, CLAVE_DATOS));
  }
}

/** Token de esta pestaña. */
export const leerToken = () => leer(sessionStorage, CLAVE_TOKEN);

/** Datos de la sesión de esta pestaña (nombre, mail, rol). */
export const leerDatosSesion = (): DatosSesion => {
  try {
    return JSON.parse(leer(sessionStorage, CLAVE_DATOS) ?? "{}") as DatosSesion;
  } catch {
    return {};
  }
};

/**
 * Guarda la sesión de esta pestaña. Con token nuevo (ingreso), además queda como
 * "última sesión" para las pestañas nuevas. Sin token (por ejemplo al cambiar la contraseña),
 * actualiza la última sesión solo si es la misma de esta pestaña.
 */
export const guardarDatosSesion = (token: string | null, datos: DatosSesion) => {
  const anterior = leerToken();
  const propio = token ?? anterior;
  if (!propio) return;
  const json = JSON.stringify(datos);
  escribir(sessionStorage, CLAVE_TOKEN, propio);
  escribir(sessionStorage, CLAVE_DATOS, json);
  if (token || leer(localStorage, CLAVE_TOKEN) === propio) {
    escribir(localStorage, CLAVE_TOKEN, propio);
    escribir(localStorage, CLAVE_DATOS, json);
  }
};

/**
 * Reemplaza el token de esta pestaña por uno renovado (la sesión se extiende sola mientras se usa).
 * Si era también la "última sesión", se actualiza ahí para que las pestañas nuevas la tomen.
 */
export const renovarToken = (nuevo: string) => {
  const anterior = leerToken();
  if (!anterior || !nuevo || anterior === nuevo) return;
  // Solo se acepta si es del mismo usuario: nunca se cambia de usuario sin iniciar sesión.
  const usuarioDe = (token: string) => leerPayload(token)?.id;
  if (!usuarioDe(nuevo) || usuarioDe(nuevo) !== usuarioDe(anterior)) return;
  escribir(sessionStorage, CLAVE_TOKEN, nuevo);
  if (leer(localStorage, CLAVE_TOKEN) === anterior) escribir(localStorage, CLAVE_TOKEN, nuevo);
};

/** Datos del token (JWT) sin validarlo: la validación real la hace el servidor. */
function leerPayload(token: string): { id?: string; exp?: number } | null {
  try {
    return JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))) as { id?: string; exp?: number };
  } catch {
    return null;
  }
}

/** Vencimiento del token (JWT) sin validarlo. */
const tokenExpiration = (token: string): number | null => {
  const exp = leerPayload(token)?.exp;
  return typeof exp === "number" ? exp * 1000 : null;
};

export type SessionState = "valid" | "expired" | "none";

export const getSessionState = (): SessionState => {
  const token = leerToken();
  if (!token) return "none";
  const exp = tokenExpiration(token);
  return exp !== null && exp <= Date.now() ? "expired" : "valid";
};

/** Cierra la sesión de esta pestaña. Las demás pestañas siguen con la suya. */
export const clearSession = () => {
  const token = leerToken();
  if (token && leer(localStorage, CLAVE_TOKEN) === token) {
    escribir(localStorage, CLAVE_TOKEN, null);
    escribir(localStorage, CLAVE_DATOS, null);
  }
  escribir(sessionStorage, CLAVE_TOKEN, null);
  escribir(sessionStorage, CLAVE_DATOS, null);
};
