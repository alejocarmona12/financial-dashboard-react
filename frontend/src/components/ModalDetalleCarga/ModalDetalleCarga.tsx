import type { Combustible } from "../../types/Combustible";
import { Button, Modal } from "../ui";
import { TIPO_EQUIPO } from "../../utils/labels";
import { formatDate, formatLiters, formatMoney } from "../../utils/format";
import styles from "./ModalDetalleCarga.module.css";

interface Props {
  open: boolean;
  carga: Combustible | null;
  onClose: () => void;
  onEditar?: (carga: Combustible) => void;
}

export default function ModalDetalleCarga({ open, carga, onClose, onEditar }: Props) {
  if (!carga) return null;
  const filas: Array<[string, string]> = [
    ["Fecha", formatDate(carga.fecha)],
    ["Tipo de equipo", TIPO_EQUIPO[carga.tipo] ?? carga.tipo],
    ["Equipo", carga.equipo],
    ["Operador", carga.operador],
    ["Litros", formatLiters(carga.litros)],
    ["Precio por litro", formatMoney(carga.precioLitro, 2)],
  ];

  return (
    <Modal
      open={open}
      size="sm"
      title="Detalle de la carga"
      description={`${carga.equipo} · ${formatDate(carga.fecha)}`}
      onClose={onClose}
      footer={
        <>
          {onEditar && <Button variant="secondary" onClick={() => onEditar(carga)}>Editar</Button>}
          <Button onClick={onClose}>Cerrar</Button>
        </>
      }
    >
      <dl className={styles.list}>
        {filas.map(([label, value]) => (
          <div key={label} className={styles.row}><dt>{label}</dt><dd>{value}</dd></div>
        ))}
        <div className={`${styles.row} ${styles.total}`}><dt>Total</dt><dd>{formatMoney(carga.total, 2)}</dd></div>
      </dl>
      {carga.observaciones && (
        <div className={styles.notes}>
          <span>Observaciones</span>
          <p>{carga.observaciones}</p>
        </div>
      )}
    </Modal>
  );
}
