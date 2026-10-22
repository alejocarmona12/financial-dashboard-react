import { useCallback, useEffect, useMemo, useState } from "react";
import { NavLink } from "react-router-dom";
import { Hash, Lock, Pencil, Plus, RefreshCw, SearchX, Trash2, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import FinancialCharts from "../components/FinancialCharts/FinancialCharts";
import ModalNuevaTransaccion from "../components/ModalNuevaTransaccion/ModalNuevaTransaccion";
import { obtenerDetalleFinanciero } from "../services/DashboardService";
import { actualizarTransaccion, crearTransaccion, eliminarTransaccion } from "../services/TransactionService";
import type { FinancialRecord } from "../types/FinancialRecord";
import type { NewTransaction } from "../types/Transaction";
import { EnlaceCorreo, Button, Card, EmptyState, ErrorMessage, KpiCard, PageHeader, SearchInput, Skeleton, StatusBadge, Table, cell, layout, useFeedback } from "../components/ui";
import { formatDate, formatMoney } from "../utils/format";
import { getErrorMessage } from "../utils/errors";
import styles from "./FinancialRecordsPage.module.css";

interface Props {
  type: "income" | "expense";
}

const MONTHS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const ORIGIN_TONE: Record<string, "success" | "info" | "neutral"> = { cobro: "success", orden: "success", combustible: "info", mantenimiento: "info", manual: "neutral" };
const EDIT_FROM: Record<string, string> = { orden: "Se edita desde Órdenes de compra", cobro: "Se edita desde Cobros", combustible: "Se edita desde Combustible", mantenimiento: "Se edita desde Mantenimiento" };

export default function FinancialRecordsPage({ type }: Props) {
  const { notify, confirm } = useFeedback();
  const [records, setRecords] = useState<FinancialRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [month, setMonth] = useState("all");
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<(NewTransaction & { id?: string }) | null>(null);

  const loadRecords = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      setRecords(await obtenerDetalleFinanciero());
    } catch (requestError) {
      setError(getErrorMessage(requestError, "No se pudieron cargar los movimientos."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRecords();
  }, [loadRecords]);

  const years = useMemo(() => {
    const set = new Set(records.map((record) => record.date.slice(0, 4)).filter((value) => /^\d{4}$/.test(value)));
    set.add(String(new Date().getFullYear()));
    return [...set].sort().reverse();
  }, [records]);

  const proveedores = useMemo(
    () => [...new Set(records.map((r) => (r.proveedor ?? "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [records]
  );
  const typedRecords = useMemo(() => records.filter((record) => record.type === type), [records, type]);

  const filteredRecords = useMemo(() => {
    const term = search.trim().toLowerCase();
    return typedRecords.filter((record) => {
      const matchesYear = year === "all" || record.date.slice(0, 4) === year;
      const matchesMonth = month === "all" || record.date.slice(5, 7) === String(Number(month) + 1).padStart(2, "0");
      const matchesSearch = !term || [record.title, record.category, record.origin, record.proveedor ?? "", record.comprobante ?? ""].some((value) => value.toLowerCase().includes(term));
      return matchesYear && matchesMonth && matchesSearch;
    });
  }, [typedRecords, month, year, search]);

  const selectedTotal = filteredRecords.reduce((total, record) => total + record.amount, 0);
  const annualYear = year === "all" ? String(new Date().getFullYear()) : year;
  const annualTotal = typedRecords.filter((record) => record.date.slice(0, 4) === annualYear).reduce((total, record) => total + record.amount, 0);
  const title = type === "income" ? "Ingresos" : "Gastos";
  const singular = type === "income" ? "ingreso" : "gasto";
  const hasFilters = search.trim() !== "" || month !== "all" || year !== String(new Date().getFullYear());

  const openNew = () => {
    setEditing(null);
    setModalOpen(true);
  };

  const openEdit = (record: FinancialRecord) => {
    setEditing({ id: record.id, title: record.title, amount: record.amount, type: record.type, category: record.category, description: record.description ?? "", date: record.date, hasIVA: record.hasIVA, proveedor: record.proveedor ?? "", comprobante: record.comprobante ?? "", enlaceCorreo: record.enlaceCorreo ?? "" });
    setModalOpen(true);
  };

  const save = async (data: NewTransaction) => {
    if (editing?.id) {
      await actualizarTransaccion(editing.id, data);
      notify({ type: "success", title: "Movimiento actualizado" });
    } else {
      await crearTransaccion(data);
      notify({ type: "success", title: data.type === "income" ? "Ingreso registrado" : "Gasto registrado" });
    }
    await loadRecords();
  };

  const remove = async (record: FinancialRecord) => {
    const ok = await confirm({ title: `¿Eliminar "${record.title}"?`, message: `${formatMoney(record.amount, 2)} · ${formatDate(record.date)}. Esta acción no se puede deshacer.`, confirmLabel: "Eliminar", tone: "danger" });
    if (!ok) return;
    try {
      await eliminarTransaccion(record.id);
      notify({ type: "success", title: "Movimiento eliminado" });
      await loadRecords();
    } catch (requestError) {
      notify({ type: "error", title: "No se pudo eliminar", message: getErrorMessage(requestError, "Intentá de nuevo.") });
    }
  };

  const periodText = `${month === "all" ? "" : `${MONTHS[Number(month)]} `}${year === "all" ? "todo el historial" : year}`;

  return (
    <div className={styles.page}>
      <PageHeader
        breadcrumbs={[{ label: "Finanzas" }, { label: title }]}
        title="Finanzas"
        description="Movimientos de dinero registrados: cobros acreditados, combustible y movimientos manuales."
        actions={<Button icon={<Plus size={18} />} onClick={openNew}>Registrar movimiento</Button>}
      />

      <nav className={styles.switch} aria-label="Tipo de movimiento">
        <NavLink to="/ingresos" className={({ isActive }) => (isActive ? styles.switchActive : undefined)}><TrendingUp size={16} />Ingresos</NavLink>
        <NavLink to="/gastos" className={({ isActive }) => (isActive ? styles.switchActive : undefined)}><TrendingDown size={16} />Gastos</NavLink>
      </nav>

      {loading && records.length === 0 ? (
        <Card><Skeleton lines={6} label="Cargando movimientos…" /></Card>
      ) : error ? (
        <div className={styles.stack}>
          <ErrorMessage>{error}</ErrorMessage>
          <div><Button variant="secondary" icon={<RefreshCw size={16} />} onClick={() => void loadRecords()}>Reintentar</Button></div>
        </div>
      ) : typedRecords.length === 0 ? (
        <Card>
          <EmptyState
            icon={type === "income" ? <TrendingUp size={22} /> : <TrendingDown size={22} />}
            title={`Todavía no hay ${title.toLowerCase()} registrados`}
            description={type === "income"
              ? "Los cobros acreditados de las órdenes aparecen acá automáticamente. También podés registrar ingresos manuales."
              : "Las cargas de combustible aparecen acá automáticamente. También podés registrar otros gastos."}
            action={<Button icon={<Plus size={18} />} onClick={openNew}>Registrar {singular}</Button>}
          />
        </Card>
      ) : (
        <div className={styles.stack}>
          <section className={styles.kpis} aria-label="Totales">
            <KpiCard label={`${title} del filtro`} value={formatMoney(selectedTotal)} detail={periodText} tone={type === "income" ? "positive" : "negative"} icon={<Wallet size={16} />} />
            <KpiCard label={`${title} ${annualYear}`} value={formatMoney(annualTotal)} detail="Total del año" tone="brand" icon={type === "income" ? <TrendingUp size={16} /> : <TrendingDown size={16} />} />
            <KpiCard label="Movimientos" value={filteredRecords.length} detail={`de ${typedRecords.length} registrados`} tone="neutral" icon={<Hash size={16} />} />
          </section>

          <Card flush>
            <div className={layout.filterBar}>
              <SearchInput value={search} onChange={setSearch} placeholder={type === "expense" ? "Buscar por concepto, categoría, proveedor o factura" : "Buscar por concepto, categoría u origen"} label={`Buscar ${title.toLowerCase()}`} />
              <select className={layout.filterSelect} value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Mes">
                <option value="all">Todos los meses</option>
                {MONTHS.map((name, index) => <option key={name} value={index}>{name}</option>)}
              </select>
              <select className={layout.filterSelect} value={year} onChange={(e) => setYear(e.target.value)} aria-label="Año">
                {years.map((value) => <option key={value} value={value}>{value}</option>)}
                <option value="all">Todos los años</option>
              </select>
            </div>
            {filteredRecords.length === 0 ? (
              <EmptyState icon={<SearchX size={20} />} title="No hay movimientos para este filtro" description="Cambiá el período o el texto de búsqueda." action={hasFilters ? <Button variant="secondary" onClick={() => { setSearch(""); setMonth("all"); setYear(String(new Date().getFullYear())); }}>Limpiar filtros</Button> : undefined} />
            ) : (
              <Table caption={title} minWidth={720} columns={[{ label: "Fecha" }, { label: "Concepto" }, { label: "Origen" }, { label: "Importe", align: "right" }, { label: "Acciones", srOnly: true }]}>
                {filteredRecords.map((record) => {
                  const source = record.sourceType ?? "manual";
                  return (
                    <tr key={record.id}>
                      <td data-label="Fecha" className={cell.muted}>{formatDate(record.date)}</td>
                      <td data-label="Concepto"><span className={cell.stack}><span>{record.title}</span><small>{[record.category, record.proveedor, record.comprobante && `Fact. ${record.comprobante}`, record.hasIVA ? "con IVA" : ""].filter(Boolean).join(" · ")}</small></span></td>
                      <td data-label="Origen"><StatusBadge status={record.origin} tone={ORIGIN_TONE[source] ?? "neutral"} /></td>
                      <td data-label="Importe" className={`${cell.right} ${cell.strong} ${type === "income" ? styles.income : styles.expense}`}>{formatMoney(record.amount, 2)}</td>
                      <td data-label="">
                        <div className={cell.actions}>
                          <EnlaceCorreo url={record.enlaceCorreo} documento={`el comprobante de ${record.title}`} />
                          {source === "manual" ? (
                            <>
                              <Button variant="ghost" size="sm" iconOnly icon={<Pencil size={16} />} aria-label={`Editar ${record.title}`} title="Editar" onClick={() => openEdit(record)} />
                              <Button variant="ghost" size="sm" iconOnly icon={<Trash2 size={16} />} aria-label={`Eliminar ${record.title}`} title="Eliminar" onClick={() => void remove(record)} />
                            </>
                          ) : (
                            <span className={styles.locked} title={EDIT_FROM[source]}><Lock size={14} aria-hidden="true" /><span className="visually-hidden">{EDIT_FROM[source]}</span></span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </Table>
            )}
          </Card>

          <FinancialCharts records={records} year={Number(annualYear)} />
        </div>
      )}

      <ModalNuevaTransaccion open={modalOpen} transaction={editing} defaultType={type} proveedores={proveedores} onClose={() => setModalOpen(false)} onSave={save} />
    </div>
  );
}
