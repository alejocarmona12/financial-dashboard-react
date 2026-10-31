import axios from "axios";
import { clearSession, leerToken, renovarToken } from "../utils/session";

// Detecta automáticamente si estás en Netlify o en tu computadora
export const API_URL = import.meta.env.PROD
  ? "https://financial-dashboard-react.onrender.com/api" // REEMPLAZÁ ESTO con la URL de tu Backend desplegado
  : "/api"; // en desarrollo pasa por el proxy de Vite (vite.config.ts) hacia localhost:4000

const api = axios.create({
  baseURL: API_URL,
});

api.interceptors.request.use((config) => {
  // Cada pestaña manda el token de su propio usuario.
  const token = leerToken();

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

// Si el token venció o es inválido, se cierra la sesión y se vuelve al login
// en lugar de dejar la aplicación con pantallas vacías.
api.interceptors.response.use(
  (response) => {
    // Sesión deslizante: el servidor manda un token nuevo cada tanto mientras se usa el sistema.
    const nuevo = response.headers?.["x-nuevo-token"];
    if (typeof nuevo === "string" && nuevo) renovarToken(nuevo);
    return response;
  },
  (error) => {
    const status = error?.response?.status;
    const url: string = error?.config?.url ?? "";

    // Usuario con contraseña temporal: tiene que cambiarla antes de seguir.
    if (status === 403 && error?.response?.data?.codigo === "CAMBIAR_PASSWORD" && window.location.pathname !== "/cambiar-password") {
      window.location.assign("/cambiar-password");
    }

    if (status === 401 && !url.includes("/auth/")) {
      clearSession();

      if (window.location.pathname !== "/") {
        window.location.assign("/?sesion=expirada");
      }
    }

    return Promise.reject(error);
  }
);

export default api;
