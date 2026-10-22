import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Check, CheckCircle2, ClipboardList, Eye, Pencil, Plus, RefreshCw, SearchX, Send, Trash2, XCircle } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { actualizarPresupuesto, crearPresupuesto, eliminarPresupuesto, obtenerPresupuestos } from "../services/PresupuestoService";
import type { EstadoPresupuesto, Presupuesto, PresupuestoInput } from "../types/Presupuesto";
import { Button, Card, EmptyState, ErrorMessage, KpiCard, Modal, PageHeader, SearchInput, Skeleton, StatusBadge, Table, Tabs, TextAreaField, TextField, cell, layout, useFeedback } from "../components/ui";
import { formatDate, formatMoney, todayInputValue } from "../utils/format";
import { getErrorMessage } from "../utils/errors";
import { focusFirstError } from "../utils/forms";
import styles from "./Presupuestos.module.css";
import { puedeEditar } from "../utils/permisos";

type Filtro = "Todos" | EstadoPresupuesto;
type Modo = "new" | "edit" | "view";

const ESTADOS: Filtro[] = ["Todos", "Borrador", "Enviado", "Aceptado", "Rechazado", "Vencido"];
const inicial = (): PresupuestoInput => ({ numero: "", cliente: "", finca: "", fecha: todayInputValue(), vigencia: todayInputValue(), descripcion: "", observaciones: "", total: 0 });

export default function Presupuestos() {
  const editar = puedeEditar("presupuestos");
  const { notify, confirm } = useFeedback();
  const [searchParams, setSearchParams] = useSearchParams();
  const [items, setItems] = useState<Presupuesto[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filtro>("Todos");
  const [selected, setSelected] = useState<Presupuesto | null>(null);
  const [mode, setMode] = useState<Modo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setItems(await obtenerPresupuestos());
    } catch (requestError) {
      setError(getErrorMessage(requestError, "No se pudieron cargar los presupuestos."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Abre el presupuesto cuando se llega desde el Centro de Control.
  useEffect(() => {
    const id = searchParams.get("open");
    const match = items.find((item) => item._id === id);
    if (match) {
      setSelected(match);
      setMode("view");
      setSearchParams({}, { replace: true });
    }
  }, [items, searchParams, setSearchParams]);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return items.filter((item) => (filter === "Todos" || item.estado === filter) && (!term || [item.numero, item.cliente, item.finca, item.descripcion].join(" ").toLowerCase().includes(term)));
  }, [items, filter, search]);

  const resumen = useMemo(() => {
    const de = (estado: EstadoPresupuesto) => items.filter((item) => item.estado === estado);
    const suma = (lista: Presupuesto[]) => lista.reduce((acc, item) => acc + item.total, 0);
    return { enviados: de("Enviado"), aceptados: de("Aceptado"), vencidos: de("Vencido"), suma, count: (estado: EstadoPresupuesto) => de(estado).length };
  }, [items]);

  const changeState = async (item: Presupuesto, estado: EstadoPresupuesto) => {
    const textos: Partial<Record<EstadoPresupuesto, string>> = { Enviado: "marcar como enviado", Aceptado: "marcar como aceptado", Rechazado: "marcar como rechazado" };
    const ok = await confirm({ title: `¿Querés ${textos[estado]} el presupuesto ${item.numero}?`, message: estado === "Enviado" ? "Una vez enviado, ya no vuelve a borrador." : "Esta respuesta del cliente queda registrada.", confirmLabel: "Confirmar", tone: estado === "Rechazado" ? "danger" : "default" });
    if (!ok) return;
    try {
      await actualizarPresupuesto(item._id, { estado });
      notify({ type: "success", title: `Presupuesto ${estado.toLowerCase()}` });
      await load();
    } catch (requestError) {
      notify({ type: "error", title: "No se pudo cambiar el estado", message: getErrorMessage(requestError, "Revisá la transición permitida.") });
    }
  };

  const remove = async (item: Presupuesto) => {
    const ok = await confirm({ title: `¿Eliminar el presupuesto ${item.numero}?`, message: "Esta acción no se puede deshacer.", confirmLabel: "Eliminar", tone: "danger" });
    if (!ok) return;
    try {
      await eliminarPresupuesto(item._id);
      notify({ type: "success", title: "Presupuesto eliminado" });
      await load();
    } catch (requestError) {
      notify({ type: "error", title: "No se pudo eliminar", message: getErrorMessage(requestError, "Solo se pueden eliminar presupuestos en borrador o rechazados.") });
    }
  };

  const nuevo = () => {
    setSelected(null);
    setMode("new");
  };

  const tabs = ESTADOS.map((estado) => ({ id: estado, label: estado === "Todos" ? "Todos" : estado, count: estado === "Todos" ? items.length : resumen.count(estado) }));

  return (
    <div className={styles.page}>
      <PageHeader
        breadcrumbs={[{ label: "Comercial" }, { label: "Presupuestos" }]}
        title="Presupuestos"
        description="Del borrador a la respuesta del cliente. Los presupuestos enviados que pasan su vigencia quedan como vencidos."
        actions={editar ? <Button icon={<Plus size={18} />} onClick={nuevo}>Nuevo presupuesto</Button> : undefined}
      />

      {loading && items.length === 0 ? (
        <Card><Skeleton lines={6} label="Cargando presupuestos…" /></Card>
      ) : error ? (
        <div className={styles.stack}>
          <ErrorMessage>{error}</ErrorMessage>
          <div><Button variant="secondary" icon={<RefreshCw size={16} />} onClick={() => void load()}>Reintentar</Button></div>
        </div>
      ) : items.length === 0 ? (
        <Card>
          <EmptyState icon={<ClipboardList size={22} />} title="Todavía no hay presupuestos" description="Creá un presupuesto para el cliente y hacé el seguimiento hasta que lo acepte o lo rechace." action={<Button icon={<Plus size={18} />} onClick={nuevo}>Nuevo presupuesto</Button>} />
        </Card>
      ) : (
        <div className={styles.stack}>
          <section className={styles.kpis} aria-label="Resumen de presupuestos">
            <KpiCard label="Esperando respuesta" value={resumen.enviados.length} detail={resumen.enviados.length ? formatMoney(resumen.suma(resumen.enviados)) : "Ninguno enviado"} tone="info" icon={<Send size={16} />} />
            <KpiCard label="Aceptados" value={resumen.aceptados.length} detail={resumen.aceptados.length ? formatMoney(resumen.suma(resumen.aceptados)) : "Ninguno aceptado"} tone="positive" icon={<CheckCircle2 size={16} />} />
            <KpiCard label="Vencidos" value={resumen.vencidos.length} detail={resumen.vencidos.length ? "Pasaron la vigencia sin respuesta" : "Ninguno vencido"} tone="warning" icon={<AlertTriangle size={16} />} />
          </section>

          <Card flush>
            <div className={styles.tabsRow}><Tabs tabs={tabs} active={filter} onChange={setFilter} label="Filtrar por estado" /></div>
            <div className={layout.filterBar}>
              <SearchInput value={search} onChange={setSearch} placeholder="Buscar por número, cliente, finca o descripción" label="Buscar presupuestos" />
              <span className={layout.resultCount}>{visible.length} de {items.length}</span>
            </div>
            {visible.length === 0 ? (
              <EmptyState icon={<SearchX size={20} />} title="No hay presupuestos para este filtro" action={<Button variant="secondary" onClick={() => { setSearch(""); setFilter("Todos"); }}>Ver todos</Button>} />
            ) : (
              <Table caption="Presupuestos" minWidth={880} columns={[{ label: "N.º" }, { label: "Cliente" }, { label: "Descripción" }, { label: "Fecha" }, { label: "Vigencia" }, { label: "Estado" }, { label: "Importe", align: "right" }, { label: "Acciones", srOnly: true }]}>
                {visible.map((item) => (
                  <tr key={item._id}>
                    <td data-label="N.º" className={cell.mono}>{item.numero}</td>
                    <td data-label="Cliente"><span className={cell.stack}><span>{item.cliente}</span>{item.finca && <small>{item.finca}</small>}</span></td>
                    <td data-label="Descripción"><span className={styles.description}>{item.descripcion}</span></td>
                    <td data-label="Fecha" className={cell.muted}>{formatDate(item.fecha)}</td>
                    <td data-label="Vigencia" className={cell.muted}>{formatDate(item.vigencia)}</td>
                    <td data-label="Estado"><StatusBadge status={item.estado} /></td>
                    <td data-label="Importe" className={`${cell.right} ${cell.strong}`}>{formatMoney(item.total)}</td>
                    <td data-label="">
                      <div className={cell.actions}>
                        <Button variant="ghost" size="sm" iconOnly icon={<Eye size={16} />} aria-label={`Ver ${item.numero}`} title="Ver" onClick={() => { setSelected(item); setMode("view"); }} />
                        {editar && <Button variant="ghost" size="sm" iconOnly icon={<Pencil size={16} />} aria-label={`Editar ${item.numero}`} title="Editar" onClick={() => { setSelected(item); setMode("edit"); }} />}
                        {editar && item.estado === "Borrador" && <Button variant="ghost" size="sm" iconOnly icon={<Send size={16} />} aria-label={`Marcar ${item.numero} como enviado`} title="Marcar como enviado" onClick={() => void changeState(item, "Enviado")} />}
                        {editar && item.estado === "Enviado" && (
                          <>
                            <Button variant="ghost" size="sm" iconOnly icon={<Check size={16} />} aria-label={`Aceptar ${item.numero}`} title="Aceptado por el cliente" onClick={() => void changeState(item, "Aceptado")} />
                            <Button variant="ghost" size="sm" iconOnly icon={<XCircle size={16} />} aria-label={`Rechazar ${item.numero}`} title="Rechazado por el cliente" onClick={() => void changeState(item, "Rechazado")} />
                          </>
                        )}
                        {editar && ["Borrador", "Rechazado"].includes(item.estado) && <Button variant="ghost" size="sm" iconOnly icon={<Trash2 size={16} />} aria-label={`Eliminar ${item.numero}`} title="Eliminar" onClick={() => void remove(item)} />}
                      </div>
                    </td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
        </div>
      )}

      <BudgetModal
        mode={mode}
        presupuesto={selected}
        onClose={() => setMode(null)}
        onEdit={() => setMode("edit")}
        onSaved={async (mensaje) => {
          setMode(null);
          notify({ type: "success", title: mensaje });
          await load();
        }}
      />
    </div>
  );
}

type Errores = Partial<Record<"numero" | "cliente" | "fecha" | "vigencia" | "total" | "descripcion", string>>;

function BudgetModal({ mode, presupuesto, onClose, onEdit, onSaved }: { mode: Modo | null; presupuesto: Presupuesto | null; onClose: () => void; onEdit: () => void; onSaved: (mensaje: string) => Promise<void> }) {
  const [form, setForm] = useState<PresupuestoInput>(inicial);
  const [errores, setErrores] = useState<Errores>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [snapshot, setSnapshot] = useState("");

  useEffect(() => {
    if (!mode) return;
    const base = presupuesto && mode !== "new"
      ? { numero: presupuesto.numero, cliente: presupuesto.cliente, finca: presupuesto.finca, fecha: presupuesto.fecha.slice(0, 10), vigencia: presupuesto.vigencia.slice(0, 10), descripcion: presupuesto.descripcion, observaciones: presupuesto.observaciones, total: presupuesto.total }
      : inicial();
    setForm(base);
    setSnapshot(JSON.stringify(base));
    setErrores({});
    setError("");
  }, [mode, presupuesto]);

  const update = <K extends keyof PresupuestoInput>(key: K, value: PresupuestoInput[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrores((current) => ({ ...current, [key]: undefined }));
  };

  const validar = () => {
    const nuevos: Errores = {};
    if (!form.numero.trim()) nuevos.numero = "Ingresá el número.";
    if (!form.cliente.trim()) nuevos.cliente = "Ingresá el cliente.";
    if (!form.fecha) nuevos.fecha = "Ingresá la fecha.";
    if (!form.vigencia) nuevos.vigencia = "Ingresá la vigencia.";
    else if (form.fecha && form.vigencia < form.fecha) nuevos.vigencia = "La vigencia no puede ser anterior a la fecha.";
    if (!(form.total > 0)) nuevos.total = "El importe debe ser mayor a cero.";
    if (!form.descripcion.trim()) nuevos.descripcion = "Describí el trabajo presupuestado.";
    setErrores(nuevos);
    return Object.keys(nuevos).length === 0;
  };

  const save = async (estado?: "Borrador" | "Enviado") => {
    setError("");
    if (!validar()) {
      focusFirstError("form-presupuesto");
      return;
    }
    setSaving(true);
    try {
      if (presupuesto && mode === "edit") {
        await actualizarPresupuesto(presupuesto._id, form);
        await onSaved("Presupuesto actualizado");
      } else {
        await crearPresupuesto({ ...form, estado: estado ?? "Borrador" });
        await onSaved(estado === "Enviado" ? "Presupuesto guardado y enviado" : "Borrador guardado");
      }
    } catch (requestError) {
      setError(getErrorMessage(requestError, "No se pudo guardar el presupuesto."));
    } finally {
      setSaving(false);
    }
  };

  if (mode === "view" && presupuesto) {
    const filas: Array<[string, React.ReactNode]> = [
      ["Estado", <StatusBadge key="estado" status={presupuesto.estado} />],
      ["Cliente", presupuesto.cliente],
      ["Finca", presupuesto.finca || "Sin especificar"],
      ["Fecha", formatDate(presupuesto.fecha)],
      ["Vigencia", formatDate(presupuesto.vigencia)],
      ["Importe", formatMoney(presupuesto.total, 2)],
    ];
    return (
      <Modal open title={`Presupuesto ${presupuesto.numero}`} onClose={onClose} footer={<>{puedeEditar("presupuestos") && <Button variant="secondary" icon={<Pencil size={16} />} onClick={onEdit}>Editar</Button>}<Button onClick={onClose}>Cerrar</Button></>}>
        <dl className={styles.detail}>
          {filas.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
        <div className={styles.textBlock}><span>Descripción</span><p>{presupuesto.descripcion}</p></div>
        {presupuesto.observaciones && <div className={styles.textBlock}><span>Observaciones</span><p>{presupuesto.observaciones}</p></div>}
      </Modal>
    );
  }

  return (
    <Modal
      open={mode === "new" || mode === "edit"}
      size="lg"
      locked={saving}
      dirty={snapshot !== "" && JSON.stringify(form) !== snapshot}
      title={mode === "edit" ? `Editar presupuesto ${presupuesto?.numero ?? ""}` : "Nuevo presupuesto"}
      description="Los campos con * son obligatorios."
      onClose={onClose}
      footer={(requestClose) => (
        <>
          <Button variant="secondary" onClick={requestClose} disabled={saving}>Cancelar</Button>
          {mode === "new" ? (
            <>
              <Button variant="secondary" loading={saving} onClick={() => void save("Borrador")}>Guardar borrador</Button>
              <Button icon={<Send size={16} />} loading={saving} onClick={() => void save("Enviado")}>Guardar y marcar enviado</Button>
            </>
          ) : (
            <Button loading={saving} onClick={() => void save()}>Guardar cambios</Button>
          )}
        </>
      )}
    >
      <form id="form-presupuesto" className={layout.formGrid} noValidate onSubmit={(event) => { event.preventDefault(); void save(mode === "new" ? "Borrador" : undefined); }}>
        {error && <div className={layout.formFull}><ErrorMessage>{error}</ErrorMessage></div>}
        <TextField label="Número" required value={form.numero} onChange={(e) => update("numero", e.target.value)} placeholder="P-0001" error={errores.numero} />
        <TextField label="Cliente" required value={form.cliente} onChange={(e) => update("cliente", e.target.value)} error={errores.cliente} />
        <TextField label="Finca / establecimiento" value={form.finca} onChange={(e) => update("finca", e.target.value)} />
        <TextField label="Importe total" required type="number" min="0" step="0.01" inputMode="decimal" value={form.total || ""} onChange={(e) => update("total", Number(e.target.value))} error={errores.total} />
        <TextField label="Fecha" required type="date" value={form.fecha} onChange={(e) => update("fecha", e.target.value)} error={errores.fecha} />
        <TextField label="Válido hasta" required type="date" value={form.vigencia} onChange={(e) => update("vigencia", e.target.value)} error={errores.vigencia} />
        <div className={layout.formFull}><TextAreaField label="Descripción" required rows={4} value={form.descripcion} onChange={(e) => update("descripcion", e.target.value)} placeholder="Trabajo a realizar, cantidades, condiciones…" error={errores.descripcion} /></div>
        <div className={layout.formFull}><TextAreaField label="Observaciones" rows={3} value={form.observaciones} onChange={(e) => update("observaciones", e.target.value)} /></div>
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  );
}
