import phdl001 from "../../assets/maquinas/phdl001.webp";
import pht003 from "../../assets/maquinas/pht003.webp";
import pht005 from "../../assets/maquinas/pht005.webp";
import pht006 from "../../assets/maquinas/pht006.webp";

// Fotos de las máquinas, incluidas en el código (no se suben desde la pantalla).
// Se buscan por patente/código. Para agregar una: poner la imagen en src/assets/maquinas
// (960×600, WebP) y sumarla acá.
const FOTOS: Record<string, string> = {
  PHDL001: phdl001,
  PHT003: pht003,
  PHT005: pht005,
  PHT006: pht006,
};

const normalizar = (texto: string) => texto.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Foto de la máquina según su patente (o el código que figure en el nombre), si hay una. */
export const fotoDeMaquina = (maquina: { patente?: string; nombre: string }): string | undefined => {
  const patente = normalizar(maquina.patente ?? "");
  if (FOTOS[patente]) return FOTOS[patente];
  const nombre = normalizar(maquina.nombre);
  const clave = Object.keys(FOTOS).find((codigo) => nombre.includes(codigo));
  return clave ? FOTOS[clave] : undefined;
};
