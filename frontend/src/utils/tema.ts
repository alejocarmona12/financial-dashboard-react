// Modo claro / oscuro. Se recuerda en este navegador y se aplica antes de dibujar la pantalla.
export type Tema = "claro" | "oscuro";
const CLAVE = "tema";
const EVENTO = "tema-cambiado";

export const leerTema = (): Tema => {
  try {
    return localStorage.getItem(CLAVE) === "oscuro" ? "oscuro" : "claro";
  } catch {
    return "claro";
  }
};

export const aplicarTema = (tema: Tema = leerTema()) => {
  const raiz = document.documentElement;
  if (tema === "oscuro") raiz.dataset.theme = "dark";
  else delete raiz.dataset.theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", tema === "oscuro" ? "#0a100c" : "#16221a");
};

export const cambiarTema = (tema: Tema) => {
  try {
    localStorage.setItem(CLAVE, tema);
  } catch {
    // Sin almacenamiento: el modo vale mientras la página esté abierta.
  }
  aplicarTema(tema);
  window.dispatchEvent(new Event(EVENTO));
};

export const EVENTO_TEMA = EVENTO;

/** Valor actual de un token de color (para gráficos SVG, que no leen variables CSS). */
export const colorToken = (nombre: string, respaldo = "#888888") => {
  try {
    return getComputedStyle(document.documentElement).getPropertyValue(nombre).trim() || respaldo;
  } catch {
    return respaldo;
  }
};
