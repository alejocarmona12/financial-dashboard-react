import { Tractor } from "lucide-react";
import type { Maquina } from "../../types/Configuracion";
import { fotoDeMaquina } from "./fotos";
import styles from "./FotoMaquina.module.css";

// Foto de una máquina con su lugar reservado (16:10). Si la máquina todavía no tiene foto
// en el código, muestra el ícono.
export default function FotoMaquina({ maquina }: { maquina: Maquina }) {
  const src = fotoDeMaquina(maquina);
  return (
    <figure className={styles.foto}>
      {src ? (
        <img src={src} alt={`Foto de ${maquina.nombre}`} className={styles.imagen} width={960} height={600} decoding="async" />
      ) : (
        <div className={styles.vacio}>
          <Tractor size={28} aria-hidden="true" />
          <span>Sin foto</span>
        </div>
      )}
    </figure>
  );
}
