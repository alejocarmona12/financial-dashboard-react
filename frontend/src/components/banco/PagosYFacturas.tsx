import { useEffect, useMemo, useState } from "react";
import { Card, ErrorMessage, StatusBadge, Table, Tabs, cell } from "../ui";
import { obtenerPagosYFacturas, type PagosYFacturas as Datos } from "../../services/BancoService";
import { getErrorMessage } from "../../utils/errors";
import { formatDate, formatMoney } from "../../utils/format";
import panel from "../paneles/Paneles.module.css";
import styles from "./Banco.module.css";

type Vista = "proveedores" | "sinFactura" | "conFactura";
const formatoCuit = (c: string) => (c.length === 11 ? `${c.slice(0, 2)}-${c.slice(2, 10)}-${c.slice(10)}` : c);

// ¿Cada pago que hicimos tiene su factura? Solo lectura: cruza los pagos del banco con las compras.
export default function PagosYFacturas({ anio }: { anio: number }) {
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState("");
  const [vista, setVista] = useState<Vista>("proveedores");

  useEffect(() => {
    let vigente = true;
    setError("");
    obtenerPagosYFacturas(anio)
      .then((d) => vigente && setDatos(d))
      .catch((e) => vigente && setError(getErrorMessage(e, "No se pudieron cruzar los pagos con las facturas.")));
    return () => { vigente = false; };
  }, [anio]);

  const faltantes = useMemo(() => (datos ? datos.proveedores.filter((p) => p.diferencia > Math.max(1, p.pagado * 0.01)) : []), [datos]);
  const sinFactura = useMemo(() => (datos ? datos.pagos.filter((p) => p.estado === "sinFactura").sort((a, b) => b.importe - a.importe) : []), [datos]);
  const conFactura = useMemo(() => (datos ? datos.pagos.filter((p) => p.estado === "conFactura") : []), [datos]);

  if (error) return <ErrorMessage>{error}</ErrorMessage>;
  if (!datos) return null;
  const r = datos.resumen;

  return (
    <Card flush title="Pagos y facturas" subtitle={`¿Cada pago que hicimos en ${anio} tiene su factura de compra? Transferencias, combustible, compras y seguros (sin impuestos, sueldos, préstamos ni movimientos entre cuentas propias).`}>
      <div className={panel.padded}>
        <ul className={styles.pfResumen}>
          <li><strong>{r.conFactura.cantidad}</strong> pagos con su factura <span>{formatMoney(r.conFactura.importe)}</span></li>
          <li><strong>{r.aProveedor.cantidad}</strong> pagos a proveedores con facturas, sin una del mismo importe (a cuenta o parciales) <span>{formatMoney(r.aProveedor.importe)}</span></li>
          <li><strong>{r.sinFactura.cantidad}</strong> pagos sin factura encontrada <span>{formatMoney(r.sinFactura.importe)}</span></li>
          {r.entreCuentasPropias.cantidad > 0 && <li><strong>{r.entreCuentasPropias.cantidad}</strong> movimientos entre cuentas propias (no llevan factura) <span>{formatMoney(r.entreCuentasPropias.importe)}</span></li>}
        </ul>
        <p className={styles.nota}>Se cruza por CUIT o nombre del proveedor que trae el banco, importe y fecha. Muchas transferencias del banco no dicen a quién se pagó: esas quedan "sin factura encontrada" aunque la factura exista. Revisalas antes de sacar conclusiones.</p>
      </div>
      <Tabs<Vista>
        label="Pagos y facturas"
        tabs={[
          { id: "proveedores", label: "Por proveedor", count: faltantes.length },
          { id: "sinFactura", label: "Sin factura encontrada", count: sinFactura.length },
          { id: "conFactura", label: "Con factura", count: conFactura.length },
        ]}
        active={vista}
        onChange={setVista}
      />
      {vista === "proveedores" && (faltantes.length === 0 ? (
        <div className={panel.padded}><p className={panel.ok}>A ningún proveedor identificado se le pagó más de lo que facturó.</p></div>
      ) : (
        <Table caption="Proveedores a los que se pagó más de lo facturado" minWidth={640} columns={[{ label: "Proveedor" }, { label: "Pagado", align: "right" }, { label: "Facturado", align: "right" }, { label: "Sin factura", align: "right" }]}>
          {faltantes.map((p) => (
            <tr key={p.cuit}>
              <td data-label="Proveedor" className={styles.concepto}>{p.nombre || (p.referencia ? `«${p.referencia}» · sin facturas cargadas` : "Sin facturas cargadas")}<small>CUIT {formatoCuit(p.cuit)} · {p.pagos} pagos · {p.facturas} facturas</small></td>
              <td data-label="Pagado" className={cell.right}>{formatMoney(p.pagado)}</td>
              <td data-label="Facturado" className={cell.right}>{formatMoney(p.facturado)}</td>
              <td data-label="Sin factura" className={`${cell.right} ${cell.strong}`}>{formatMoney(p.diferencia)}</td>
            </tr>
          ))}
        </Table>
      ))}
      {vista === "sinFactura" && (
        <Table caption="Pagos sin factura encontrada" minWidth={560} columns={[{ label: "Fecha" }, { label: "Concepto en el banco" }, { label: "Importe", align: "right" }]}>
          {sinFactura.slice(0, 300).map((p) => (
            <tr key={p._id}>
              <td data-label="Fecha">{formatDate(p.fecha)}</td>
              <td data-label="Concepto" className={styles.concepto}>{p.concepto}{p.proveedor && <small>CUIT {formatoCuit(p.proveedor.cuit)} · sin facturas cargadas</small>}</td>
              <td data-label="Importe" className={cell.right}>{formatMoney(p.importe, 2)}</td>
            </tr>
          ))}
        </Table>
      )}
      {vista === "conFactura" && (
        <Table caption="Pagos con su factura" minWidth={640} columns={[{ label: "Fecha" }, { label: "Pago" }, { label: "Factura" }, { label: "Importe", align: "right" }]}>
          {conFactura.map((p) => (
            <tr key={p._id}>
              <td data-label="Fecha">{formatDate(p.fecha)}</td>
              <td data-label="Pago" className={styles.concepto}>{p.proveedor?.nombre || p.concepto}<small>{p.concepto}</small></td>
              <td data-label="Factura"><StatusBadge tone="success" status={`${p.factura!.tipo} ${p.factura!.numero}`} /><small className={styles.pfFecha}>{formatDate(p.factura!.fecha)}</small></td>
              <td data-label="Importe" className={cell.right}>{formatMoney(p.importe, 2)}</td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  );
}
