// Sesión del usuario guardada en el navegador.

/** Lee el vencimiento del token (JWT) sin validarlo: la validación real la hace el servidor. */
const tokenExpiration = (token: string): number | null => {
  try {
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))) as { exp?: number };
    return typeof payload.exp === "number" ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
};

export type SessionState = "valid" | "expired" | "none";

export const getSessionState = (): SessionState => {
  const token = localStorage.getItem("token");
  if (!token) return "none";
  const exp = tokenExpiration(token);
  return exp !== null && exp <= Date.now() ? "expired" : "valid";
};

export const clearSession = () => {
  localStorage.removeItem("token");
  localStorage.removeItem("auth");
};
