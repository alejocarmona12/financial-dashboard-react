import { useCallback, useEffect, useMemo, useState } from "react";
import { FileCheck2, RefreshCw } from "lucide-react";
import { Button, Card, EmptyState, ErrorMessage, Modal, SelectField, Skeleton, StatusBadge, Table, TextField, cell, useFeedback, type StatusTone } from "../ui";
import { ESTADOS_CHEQUE, type ChequeListado, type EstadoCheque } from "../../types/Cobro";
import { actualizarCheque, listarCheques } from "../../services/CobroService";
import { getErrorMessage } from "../../utils/errors";
import { formatDate, formatMoney, todayInputValue } from "../../utils/format";
import styles from "./Cobros.module.css";

const TONO: Record<EstadoCheque, StatusTone> = {
  "En cartera": "warning",
  Endosado: "info",
  "Cambiado en financiera": "info",
  Depositado: "success",
  Rechazado: "danger",
};

// Cheques recibidos de los clientes: cuáles siguen en cartera y qué se hizo con cada uno.
export default function ChequesSeccion({ onCambio }: { onCambio?: () => void }) {
  const { notify } = useFeedback();
  const [cheques, setCheques] = useState<ChequeListado[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filtro, setFiltro] = useState<EstadoCheque | "">("En cartera");
  const [editando, setEditando] = useState<ChequeListado | null>(null);
  const [form, setForm] = useState({ estado: "En cartera" as EstadoCheque, fechaEstado: todayInputValue(), destino: "", importeRecibido: "" as number | "", observaciones: "" });
  const [guardando, setGuardando] = useState(false);
  const [errorForm, setErrorForm] = useState("");

  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      setCheques(await listarCheques());
    } catch (e) {
      setError(getErrorMessage(e, "No se pudieron cargar los cheques."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const visibles = useMemo(() => cheques.filter((c) => !filtro || c.estado === filtro), [cheques, filtro]);
  const enCartera = cheques.filter((c) => c.estado === "En cartera");
  const hoy = todayInputValue();

  const abrir = (c: ChequeListado) => {
    setEditando(c);
    setErrorForm("");
    setForm({ estado: c.estado === "En cartera" ? "Endosado" : c.estado, fechaEstado: c.fechaEstado?.slice(0, 10) ?? hoy, destino: c.destino ?? "", importeRecibido: c.importeRecibido ?? "", observaciones: c.observaciones ?? "" });
  };

  const guardar = async () => {
    if (!editando) return;
    try {
      setGuardando(true);
      setErrorForm("");
      await actualizarCheque(editando.cobroId, editando._id, form);
      notify({ type: "success", title: `Cheque ${editando.numero || ""} actualizado`, message: form.estado });
      setEditando(null);
      await cargar();
      onCambio?.();
    } catch (e) {
      setErrorForm(getErrorMessage(e, "No se pudo actualizar el cheque."));
    } finally {
      setGuardando(false);
    }
  };

  const costo = editando && form.estado === "Cambiado en financiera" && form.importeRecibido !== "" ? editando.importe - Number(form.importeRecibido) : null;

  return (
    <Card flush title="Cheques recibidos" subtitle={`En cartera: ${enCartera.length} ${enCartera.length === 1 ? "cheque" : "cheques"} por ${formatMoney(enCartera.reduce((s, c) => s + c.importe, 0), 2)}. Los cheques se cargan dentro de cada orden de pago (medio de pago: cheques).`}>
      <div className={styles.filters}>
        <label>Estado
          <select value={filtro} onChange={(e) => setFiltro(e.target.value as EstadoCheque | "")}>
            <option value="">Todos</option>
            {ESTADOS_CHEQUE.map((e) => <option key={e} value={e}>{e}</option>)}
          </select>
        </label>
      </div>
      {loading ? (
        <div className={styles.padded}><Skeleton lines={4} label="Cargando cheques…" /></div>
      ) : error ? (
        <div className={styles.padded}><ErrorMessage>{error}</ErrorMessage><Button variant="secondary" icon={<RefreshCw size={16} />} onClick={() => void cargar()}>Reintentar</Button></div>
      ) : visibles.length === 0 ? (
        <EmptyState icon={<FileCheck2 size={22} />} title={filtro ? `No hay cheques "${filtro.toLowerCase()}"` : "Todavía no hay cheques"} description="Cuando un cliente pague con cheques, registrá la orden de pago con medio de pago «Cheques»." />
      ) : (
        <Table caption="Cheques recibidos" minWidth={860} columns={[{ label: "Fecha de pago" }, { label: "Cheque" }, { label: "Cliente y facturas" }, { label: "Importe", align: "right" }, { label: "Estado" }, { label: "Acciones", srOnly: true }]}>
          {visibles.map((c) => {
            const vencido = c.estado === "En cartera" && c.fechaPago.slice(0, 10) <= hoy;
            return (
              <tr key={c._id}>
                <td data-label="Fecha de pago"><div className={cell.stack}><span>{formatDate(c.fechaPago)}</span>{vencido && <small>Ya se puede cobrar</small>}</div></td>
                <td data-label="Cheque"><div className={cell.stack}><span className={styles.mono}>{c.tipo} {c.numero || "s/n"}</span><small>{[c.banco, c.librador].filter(Boolean).join(" · ") || "—"}</small></div></td>
                <td data-label="Cliente y facturas"><div className={cell.stack}><span>{c.cliente}</span><small>{c.numeroOrdenPago} · {c.facturas.filter(Boolean).join(" + ") || "—"}</small></div></td>
                <td data-label="Importe" className={`${cell.right} ${cell.strong}`}>{formatMoney(c.importe, 2)}</td>
                <td data-label="Estado">
                  <div className={cell.stack}>
                    <StatusBadge status={c.estado} tone={TONO[c.estado]} />
                    {c.estado !== "En cartera" && <small>{[c.fechaEstado ? formatDate(c.fechaEstado) : "", c.destino, c.importeRecibido !== undefined && c.estado === "Cambiado en financiera" ? `recibido ${formatMoney(c.importeRecibido, 2)}` : ""].filter(Boolean).join(" · ")}</small>}
                  </div>
                </td>
                <td data-label=""><div className={cell.actions}><Button variant="secondary" size="sm" onClick={() => abrir(c)}>{c.estado === "En cartera" ? "¿Qué hiciste?" : "Cambiar"}</Button></div></td>
              </tr>
            );
          })}
        </Table>
      )}

      <Modal
        open={Boolean(editando)}
        title={editando ? `Cheque ${editando.numero || "s/n"} · ${formatMoney(editando.importe, 2)}` : "Cheque"}
        description={editando ? `${editando.cliente} · fecha de pago ${formatDate(editando.fechaPago)}` : undefined}
        onClose={() => setEditando(null)}
        locked={guardando}
        footer={(cerrar) => (
          <>
            <Button variant="secondary" onClick={cerrar} disabled={guardando}>Cancelar</Button>
            <Button onClick={() => void guardar()} loading={guardando}>Guardar</Button>
          </>
        )}
      >
        <div className={styles.form}>
          {errorForm && <ErrorMessage>{errorForm}</ErrorMessage>}
          <SelectField label="¿Qué pasó con el cheque?" value={form.estado} onChange={(e) => setForm((f) => ({ ...f, estado: e.target.value as EstadoCheque }))}>
            {ESTADOS_CHEQUE.map((e) => <option key={e} value={e}>{e === "En cartera" ? "Sigue en cartera" : e}</option>)}
          </SelectField>
          {form.estado !== "En cartera" && <TextField label="Fecha" type="date" required value={form.fechaEstado} onChange={(e) => setForm((f) => ({ ...f, fechaEstado: e.target.value }))} />}
          {(form.estado === "Endosado" || form.estado === "Cambiado en financiera") && (
            <TextField label={form.estado === "Endosado" ? "A quién se lo endosaste" : "Financiera"} required={form.estado === "Endosado"} value={form.destino} onChange={(e) => setForm((f) => ({ ...f, destino: e.target.value }))} />
          )}
          {form.estado === "Cambiado en financiera" && (
            <TextField
              label="Cuánto te dieron"
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              required
              value={form.importeRecibido === "" ? "" : String(form.importeRecibido)}
              hint={costo !== null ? `Costo de la financiera: ${formatMoney(costo, 2)} (se descuenta como gasto en Ganancias).` : "Lo que recibiste en mano o transferido."}
              onChange={(e) => setForm((f) => ({ ...f, importeRecibido: e.target.value === "" ? "" : Number(e.target.value) }))}
            />
          )}
          {form.estado === "Rechazado" && <p className={styles.error}>Si el cheque fue rechazado, esa plata no entró: editá la orden de pago para sacar el cheque, así la factura vuelve a quedar con saldo.</p>}
          <TextField label="Observaciones" value={form.observaciones} onChange={(e) => setForm((f) => ({ ...f, observaciones: e.target.value }))} />
        </div>
      </Modal>
    </Card>
  );
}
