import { Eye, Pencil, Trash2 } from "lucide-react";
import { Button, Table, cell } from "../ui";
import type { Combustible } from "../../types/Combustible";
import { formatDate, formatLiters, formatMoney } from "../../utils/format";
import { TIPO_EQUIPO } from "../../utils/labels";


interface Props {
  cargas: Combustible[];
  onVer: (carga: Combustible) => void;
  /** Sin estas funciones (usuario de solo consulta) no se muestran los botones. */
  onEditar?: (carga: Combustible) => void;
  onEliminar?: (carga: Combustible) => void;
}

export default function TablaCombustible({ cargas, onVer, onEditar, onEliminar }: Props) {
  return (
    <Table
      caption="Cargas de combustible"
      minWidth={760}
      columns={[
        { label: "Fecha" },
        { label: "Equipo" },
        { label: "Operador" },
        { label: "Litros", align: "right" },
        { label: "Precio / L", align: "right" },
        { label: "Total", align: "right" },
        { label: "Acciones", srOnly: true },
      ]}
    >
      {cargas.map((carga) => (
        <tr key={carga._id}>
          <td data-label="Fecha" className={cell.muted}>{formatDate(carga.fecha)}</td>
          <td data-label="Equipo"><span className={cell.stack}><span>{carga.equipo}</span><small>{TIPO_EQUIPO[carga.tipo] ?? carga.tipo}</small></span></td>
          <td data-label="Operador">{carga.operador}</td>
          <td data-label="Litros" className={cell.right}>{formatLiters(carga.litros)}</td>
          <td data-label="Precio / L" className={cell.right}>{formatMoney(carga.precioLitro, 2)}</td>
          <td data-label="Total" className={`${cell.right} ${cell.strong}`}>{formatMoney(carga.total, 2)}</td>
          <td data-label="">
            <div className={cell.actions}>
              <Button variant="ghost" size="sm" iconOnly icon={<Eye size={17} />} aria-label={`Ver carga de ${carga.equipo}`} title="Ver detalle" onClick={() => onVer(carga)} />
              {onEditar && <Button variant="ghost" size="sm" iconOnly icon={<Pencil size={17} />} aria-label={`Editar carga de ${carga.equipo}`} title="Editar" onClick={() => onEditar(carga)} />}
              {onEliminar && <Button variant="ghost" size="sm" iconOnly icon={<Trash2 size={17} />} aria-label={`Eliminar carga de ${carga.equipo}`} title="Eliminar" onClick={() => onEliminar(carga)} />}
            </div>
          </td>
        </tr>
      ))}
    </Table>
  );
}
