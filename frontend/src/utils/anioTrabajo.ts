import { useCallback, useEffect, useState } from "react";

// Año de trabajo: separa compras, ventas, IVA y Ganancias por año (2025, 2026, 2027…).
// Se recuerda por pestaña (como la sesión) y se comparte entre las pantallas de esa pestaña.
// Una pestaña nueva arranca con el último año elegido.

const CLAVE = "anioTrabajo";
const EVENTO = "anio-trabajo";

const valido = (v: unknown) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 2000 && n <= 2100 ? n : null;
};

const leer = (): number => {
  try {
    return valido(sessionStorage.getItem(CLAVE)) ?? valido(localStorage.getItem(CLAVE)) ?? new Date().getFullYear();
  } catch {
    return new Date().getFullYear();
  }
};

export const useAnioTrabajo = () => {
  const [anio, setEstado] = useState<number>(leer);

  useEffect(() => {
    const actualizar = () => setEstado(leer());
    window.addEventListener(EVENTO, actualizar);
    return () => window.removeEventListener(EVENTO, actualizar);
  }, []);

  const setAnio = useCallback((nuevo: number) => {
    try {
      sessionStorage.setItem(CLAVE, String(nuevo));
      localStorage.setItem(CLAVE, String(nuevo));
    } catch {
      // Almacenamiento bloqueado: el año vale mientras la página esté abierta.
    }
    setEstado(nuevo);
    window.dispatchEvent(new Event(EVENTO));
  }, []);

  return [anio, setAnio] as const;
};
