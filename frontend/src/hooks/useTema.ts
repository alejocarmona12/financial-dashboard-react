import { useEffect, useState } from "react";
import { EVENTO_TEMA, leerTema, type Tema } from "../utils/tema";

/** Modo actual (claro u oscuro); se actualiza cuando el usuario lo cambia. */
export const useTema = (): Tema => {
  const [tema, setTema] = useState<Tema>(leerTema);
  useEffect(() => {
    const actualizar = () => setTema(leerTema());
    window.addEventListener(EVENTO_TEMA, actualizar);
    return () => window.removeEventListener(EVENTO_TEMA, actualizar);
  }, []);
  return tema;
};
