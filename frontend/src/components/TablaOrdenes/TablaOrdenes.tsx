import { Eye, Pencil, Trash2 } from "lucide-react";
import { Button, EnlaceCorreo, StatusBadge, Table, cell } from "../ui";
import type { Orden } from "../../types/Orden";
import { formatDate, formatMoney } from "../../utils/format";

interface Props {
  ordenes: Orden[];
  onVer: (orden: Orden) => void;
  /** Sin estas funciones (usuario de solo consulta) no se muestran los botones. */
  onEditar?: (orden: Orden) => void;
  onEliminar?: (orden: Orden) => void;
}

export default function TablaOrdenes({ ordenes, onVer, onEditar, onEliminar }: Props) {
  return (
    <Table
      caption="Órdenes de compra"
      minWidth={760}
      columns={[
        { label: "N.º OC" },
        { label: "Cliente" },
        { label: "Fecha" },
        { label: "Estado" },
        { label: "Total", align: "right" },
        { label: "Acciones", align: "right", srOnly: true },
      ]}
    >
      {ordenes.map((orden) => (
        <tr key={orden._id ?? orden.numero}>
          <td data-label="N.º OC" className={cell.mono}>{orden.numero}</td>
          <td data-label="Cliente">
            <span className={cell.stack}>
              <span>{orden.cliente}</span>
              {orden.finca && <small>{orden.finca}</small>}
            </span>
          </td>
          <td data-label="Fecha" className={cell.muted}>{formatDate(orden.fecha)}</td>
          <td data-label="Estado"><StatusBadge status={orden.estado} /></td>
          <td data-label="Total" className={`${cell.right} ${cell.strong}`}>
            {orden.total > 0 ? formatMoney(orden.total) : <span className={cell.muted}>Sin importe</span>}
          </td>
          <td data-label="">
            <div className={cell.actions}>
              <Button variant="ghost" size="sm" iconOnly icon={<Eye size={17} />} aria-label={`Ver expediente de ${orden.numero}`} title="Ver expediente" onClick={() => onVer(orden)} />
              {onEditar && <Button variant="ghost" size="sm" iconOnly icon={<Pencil size={17} />} aria-label={`Editar ${orden.numero}`} title="Editar" onClick={() => onEditar(orden)} />}
              <EnlaceCorreo url={orden.enlaceCorreo} documento={`la OC ${orden.numero}`} />
              {onEliminar && <Button variant="ghost" size="sm" iconOnly icon={<Trash2 size={17} />} aria-label={`Eliminar ${orden.numero}`} title="Eliminar" onClick={() => onEliminar(orden)} />}
            </div>
          </td>
        </tr>
      ))}
    </Table>
  );
}
