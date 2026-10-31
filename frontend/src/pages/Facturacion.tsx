import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CircleDollarSign, Clock, FileText, Percent, ReceiptText, RefreshCw, SearchX } from "lucide-react";
import { obtenerFacturacion, type FacturaListado } from "../services/FacturaService";
import { Button, Card, EmptyState, ErrorMessage, KpiCard, PageHeader, SearchInput, Skeleton, StatusBadge, Table, cell, layout } from "../components/ui";
import { formatDate, formatMoney } from "../utils/format";
import { getErrorMessage } from "../utils/errors";
import styles from "./Facturacion.module.css";
import { puedeVer } from "../utils/permisos";

const MONTHS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
type EstadoFiltro = "Todos" | "Con saldo" | FacturaListado["estado"];

export default function Facturacion() {
  // El contador no entra a Órdenes de compra: carga las facturas desde Cobros.
  const veOrdenes = puedeVer("ordenes");
  const [items, setItems] = useState<FacturaListado[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [estado, setEstado] = useState<EstadoFiltro>("Todos");
  const [month, setMonth] = useState("all");
  const [year, setYear] = useState("all");

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      setItems(await obtenerFacturacion());
    } catch (requestError) {
      setError(getErrorMessage(requestError, "No se pudo cargar la facturación."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const years = useMemo(() => [...new Set(items.map((item) => String(new Date(item.fecha).getUTCFullYear())))].sort().reverse(), [items]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return items.filter((item) => {
      const date = new Date(item.fecha);
      const matchesYear = year === "all" || String(date.getUTCFullYear()) === year;
      const matchesMonth = month === "all" || date.getUTCMonth() === Number(month);
      const matchesEstado = estado === "Todos" || (estado === "Con saldo" ? item.saldo > 0 : item.estado === estado);
      const matchesSearch = !term || [item.numero ?? "", item.cliente, item.ordenNumero ?? ""].some((value) => value.toLowerCase().includes(term));
      return matchesYear && matchesMonth && matchesEstado && matchesSearch;
    });
  }, [items, search, estado, month, year]);

  // Los totales respetan los filtros de período; el saldo pendiente es siempre a la fecha.
  const totals = useMemo(() => {
    const activos = filtered.filter((item) => item.estado !== "Cancelada");
    const conIva = activos.filter((item) => item.iva !== null);
    return {
      facturado: activos.reduce((acc, item) => acc + item.total, 0),
      iva: conIva.reduce((acc, item) => acc + (item.iva ?? 0), 0),
      sinDetalleIva: activos.length - conIva.length,
      cobrado: activos.reduce((acc, item) => acc + item.cobradoBruto, 0),
      saldo: items.filter((item) => item.estado !== "Cancelada").reduce((acc, item) => acc + item.saldo, 0),
      conSaldo: items.filter((item) => item.saldo > 0).length,
    };
  }, [filtered, items]);

  const hasFilters = search.trim() !== "" || estado !== "Todos" || month !== "all" || year !== "all";
  const clearFilters = () => {
    setSearch("");
    setEstado("Todos");
    setMonth("all");
    setYear("all");
  };
  const periodo = hasFilters && (month !== "all" || year !== "all") ? `${month !== "all" ? `${MONTHS[Number(month)]} ` : ""}${year !== "all" ? year : ""}`.trim() : "Todas las facturas";

  return (
    <div className={styles.page}>
      <PageHeader
        breadcrumbs={[{ label: "Facturación y cobranza" }, { label: "Facturación" }]}
        title="Facturación"
        description="Facturas emitidas, lo cobrado de cada una y el saldo pendiente. Las facturas se registran desde el expediente de cada orden."
      />

      {loading && items.length === 0 ? (
        <Card><Skeleton lines={6} label="Cargando facturación…" /></Card>
      ) : error ? (
        <div className={styles.stack}>
          <ErrorMessage>{error}</ErrorMessage>
          <div><Button variant="secondary" icon={<RefreshCw size={16} />} onClick={() => void load()}>Reintentar</Button></div>
        </div>
      ) : items.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ReceiptText size={22} />}
            title="Todavía no hay facturas emitidas"
            description={veOrdenes ? "Para facturar, abrí una orden de compra, cargá sus trabajos y registrá la factura desde la pestaña Facturas del expediente." : "Las facturas emitidas se cargan desde Cobros (botón «Cargar factura») o se importan de ARCA en Compras e IVA."}
            action={veOrdenes ? <Link className={styles.linkButton} to="/ordenes-compra">Ir a Órdenes de compra</Link> : <Link className={styles.linkButton} to="/cobros">Ir a Cobros</Link>}
          />
        </Card>
      ) : (
        <div className={styles.stack}>
          <section className={styles.kpis} aria-label="Totales de facturación">
            <KpiCard label="Facturado" value={formatMoney(totals.facturado)} detail={periodo} tone="brand" icon={<FileText size={16} />} />
            <KpiCard label="IVA débito" value={formatMoney(totals.iva)} detail={totals.sinDetalleIva > 0 ? `${totals.sinDetalleIva} sin detalle de IVA (circuito anterior)` : "Según el IVA de cada trabajo"} tone="info" icon={<Percent size={16} />} />
            <KpiCard label="Cobrado (bruto)" value={formatMoney(totals.cobrado)} detail="Incluye retenciones aplicadas" tone="positive" icon={<CircleDollarSign size={16} />} />
            <KpiCard label="Saldo a cobrar" value={formatMoney(totals.saldo)} detail={totals.conSaldo > 0 ? `${totals.conSaldo} ${totals.conSaldo === 1 ? "factura" : "facturas"} con saldo, a la fecha` : "No hay saldos pendientes"} tone="warning" icon={<Clock size={16} />} />
          </section>

          <Card flush>
            <div className={layout.filterBar}>
              <SearchInput value={search} onChange={setSearch} placeholder="Buscar por factura, cliente u orden" label="Buscar facturas" />
              <select className={layout.filterSelect} value={estado} onChange={(e) => setEstado(e.target.value as EstadoFiltro)} aria-label="Estado">
                <option value="Todos">Todos los estados</option>
                <option value="Con saldo">Con saldo pendiente</option>
                <option value="Pendiente">Pendiente</option>
                <option value="Parcial">Parcial</option>
                <option value="Pagada">Pagada</option>
                <option value="Cancelada">Cancelada</option>
              </select>
              <select className={layout.filterSelect} value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Mes">
                <option value="all">Todos los meses</option>
                {MONTHS.map((name, index) => <option key={name} value={index}>{name}</option>)}
              </select>
              <select className={layout.filterSelect} value={year} onChange={(e) => setYear(e.target.value)} aria-label="Año">
                <option value="all">Todos los años</option>
                {years.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </div>
            {filtered.length === 0 ? (
              <EmptyState icon={<SearchX size={20} />} title="No hay facturas para este filtro" action={hasFilters ? <Button variant="secondary" onClick={clearFilters}>Limpiar filtros</Button> : undefined} />
            ) : (
              <Table caption="Facturas" minWidth={920} columns={[{ label: "Factura" }, { label: "Fecha" }, { label: "Cliente" }, { label: "Orden" }, { label: "Total", align: "right" }, { label: "Cobrado", align: "right" }, { label: "Saldo", align: "right" }, { label: "Estado" }]}>
                {filtered.map((item) => (
                  <tr key={item.id}>
                    <td data-label="Factura">{item.numero ? <span className={cell.mono}>{item.numero}</span> : <span className={cell.muted} title="Orden marcada como facturada antes del registro de facturas">Circuito anterior</span>}</td>
                    <td data-label="Fecha" className={cell.muted}>{formatDate(item.fecha)}</td>
                    <td data-label="Cliente">{item.cliente}</td>
                    <td data-label="Orden">{item.ordenId && item.ordenNumero ? (veOrdenes ? <Link className={styles.orderLink} to={`/ordenes-compra?open=${item.ordenId}`}>{item.ordenNumero}</Link> : <span>{item.ordenNumero}</span>) : <span className={cell.muted}>—</span>}</td>
                    <td data-label="Total" className={`${cell.right} ${cell.strong}`}>{item.total > 0 ? formatMoney(item.total, 2) : <span className={cell.muted}>Sin importe</span>}</td>
                    <td data-label="Cobrado" className={cell.right}>{item.cobradoBruto > 0 ? formatMoney(item.cobradoBruto, 2) : <span className={cell.muted}>—</span>}</td>
                    <td data-label="Saldo" className={`${cell.right} ${item.saldo > 0 ? styles.saldo : cell.muted}`}>{item.saldo > 0 ? formatMoney(item.saldo, 2) : "—"}</td>
                    <td data-label="Estado"><StatusBadge status={item.estado} /></td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
