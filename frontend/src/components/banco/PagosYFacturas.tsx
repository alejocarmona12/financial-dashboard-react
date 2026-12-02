import { useEffect, useMemo, useState } from "react";
import { Card, ErrorMessage, StatusBadge, Table, Tabs, cell } from "../ui";
import { obtenerPagosYFacturas, type PagosYFacturas as Datos } from "../../services/BancoService";
import { getErrorMessage } from "../../utils/errors";
import { formatDate, formatMoney } from "../../utils/format";
import panel from "../paneles/Paneles.module.css";
import styles from "./Banco.module.css";

type Vista = "sinFactura" | "proveedores" | "propuestas" | "conFactura";
type Pago = Datos["pagos"][number];
const formatoCuit = (c: string) => (c.length === 11 ? `${c.slice(0, 2)}-${c.slice(2, 10)}-${c.slice(10)}` : c);
const CLAVE_UMBRALES = "pagos-facturas-umbrales";
const leerUmbrales = () => {
  try {
    const u = JSON.parse(localStorage.getItem(CLAVE_UMBRALES) ?? "null") as { dias: number; monto: number } | null;
    return u && Number.isFinite(u.dias) && Number.isFinite(u.monto) ? u : { dias: 30, monto: 10000 };
  } catch {
    return { dias: 30, monto: 10000 };
  }
};

const FilaPago = ({ p }: { p: Pago }) => (
  <tr>
    <td data-label="Fecha">{formatDate(p.fecha)}<small className={styles.pfFecha}>hace {p.dias} días</small></td>
    <td data-label="Pago" className={styles.concepto}>{p.proveedor?.nombre || p.concepto}{p.destino && <> <StatusBadge tone="info" status={p.destino} /></>}<small>{p.proveedor?.nombre ? p.concepto : p.proveedor ? `CUIT ${formatoCuit(p.proveedor.cuit)} · sin facturas cargadas` : ""}</small></td>
    <td data-label="Factura">
      {p.factura ? (
        <>
          <StatusBadge tone={p.estado === "conFactura" ? "success" : "warning"} status={`${p.factura.tipo} ${p.factura.numero}`} />
          <small className={styles.pfFecha}>{formatDate(p.factura.fecha)} · {p.motivo}</small>
        </>
      ) : "—"}
    </td>
    <td data-label="Importe" className={cell.right}>{formatMoney(p.importe, 2)}</td>
  </tr>
);

// ¿Cada pago que hicimos tiene su factura? Solo lectura: cruza los pagos del banco con las compras.
export default function PagosYFacturas({ anio }: { anio: number }) {
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState("");
  const [vista, setVista] = useState<Vista>("sinFactura");
  const [umbrales, setUmbrales] = useState(leerUmbrales);

  useEffect(() => {
    let vigente = true;
    setError("");
    try { localStorage.setItem(CLAVE_UMBRALES, JSON.stringify(umbrales)); } catch { /* sin almacenamiento */ }
    const espera = setTimeout(() => {
      obtenerPagosYFacturas(anio, umbrales)
        .then((d) => vigente && setDatos(d))
        .catch((e) => vigente && setError(getErrorMessage(e, "No se pudieron cruzar los pagos con las facturas.")));
    }, 300);
    return () => { vigente = false; clearTimeout(espera); };
  }, [anio, umbrales]);

  const faltantes = useMemo(() => (datos ? datos.proveedores.filter((p) => p.diferencia > Math.max(1, p.pagado * 0.01)) : []), [datos]);
  const alertas = useMemo(() => (datos ? datos.pagos.filter((p) => p.alerta).sort((a, b) => b.importe - a.importe) : []), [datos]);
  const propuestas = useMemo(() => (datos ? datos.pagos.filter((p) => p.estado === "propuesta") : []), [datos]);
  const conFactura = useMemo(() => (datos ? datos.pagos.filter((p) => p.estado === "conFactura") : []), [datos]);

  if (error) return <ErrorMessage>{error}</ErrorMessage>;
  if (!datos) return null;
  const r = datos.resumen;
  const sinAlerta = r.sinFactura.cantidad - r.alertas.cantidad;
  const cambiar = (campo: "dias" | "monto", valor: string) => {
    const n = Number(valor);
    if (valor !== "" && Number.isFinite(n) && n >= 0) setUmbrales((u) => ({ ...u, [campo]: n }));
  };

  return (
    <Card flush title="Pagos y facturas" subtitle={`¿Cada pago que hicimos en ${anio} tiene su factura de compra? Transferencias, combustible, compras y seguros (sin impuestos, sueldos, préstamos ni movimientos entre cuentas propias).`}>
      <div className={panel.padded}>
        <ul className={styles.pfResumen}>
          <li><strong>{r.conFactura.cantidad}</strong> pagos con su factura (mismo CUIT) <span>{formatMoney(r.conFactura.importe)}</span></li>
          <li><strong>{r.propuestas.cantidad}</strong> cruces propuestos sin CUIT, para confirmar <span>{formatMoney(r.propuestas.importe)}</span></li>
          <li><strong>{r.aProveedor.cantidad}</strong> pagos a proveedores con facturas, sin una del mismo importe (a cuenta o parciales) <span>{formatMoney(r.aProveedor.importe)}</span></li>
          <li><strong>{r.alertas.cantidad}</strong> pagos sin factura de más de {r.umbrales.dias} días y más de {formatMoney(r.umbrales.monto)} <span>{formatMoney(r.alertas.importe)}</span></li>
          {r.entreCuentasPropias.cantidad > 0 && <li><strong>{r.entreCuentasPropias.cantidad}</strong> movimientos entre cuentas propias (no llevan factura) <span>{formatMoney(r.entreCuentasPropias.importe)}</span></li>}
        </ul>
        <div className={styles.pfUmbrales}>
          <label>Marcar sin factura si pasaron más de <input type="number" min={0} max={365} value={umbrales.dias} onChange={(e) => cambiar("dias", e.target.value)} aria-label="Días" /> días</label>
          <label>y el pago supera $ <input type="number" min={0} step={1000} value={umbrales.monto} onChange={(e) => cambiar("monto", e.target.value)} aria-label="Monto mínimo" /></label>
        </div>
        <p className={styles.nota}>
          {sinAlerta > 0 && `${sinAlerta} pagos sin factura más recientes o más chicos no se marcan. `}
          Muchas transferencias del banco no dicen a quién se pagó: quedan "sin factura" aunque la factura exista. Revisalas antes de sacar conclusiones.
        </p>
      </div>
      <Tabs<Vista>
        label="Pagos y facturas"
        tabs={[
          { id: "sinFactura", label: "Sin factura", count: alertas.length },
          { id: "proveedores", label: "Por proveedor", count: faltantes.length },
          { id: "propuestas", label: "Propuestos", count: propuestas.length },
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
      {vista !== "proveedores" && (() => {
        const lista = vista === "sinFactura" ? alertas : vista === "propuestas" ? propuestas : conFactura;
        if (!lista.length) return <div className={panel.padded}><p className={panel.ok}>No hay pagos en esta lista.</p></div>;
        return (
          <Table caption="Pagos" minWidth={680} columns={[{ label: "Fecha" }, { label: "Pago" }, { label: "Factura" }, { label: "Importe", align: "right" }]}>
            {lista.slice(0, 300).map((p) => <FilaPago key={p._id} p={p} />)}
          </Table>
        );
      })()}
    </Card>
  );
}
