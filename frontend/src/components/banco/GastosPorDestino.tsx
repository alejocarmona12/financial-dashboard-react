import { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button, Card, ErrorMessage, Modal, SelectField, StatusBadge, Table, TextField, cell, useFeedback } from "../ui";
import {
  actualizarRegla, borrarRegla, crearRegla, listarReglas, obtenerGastosPorDestino,
  type GastosPorDestino as Datos, type ReglaConcepto, type ReglaInput, type TipoRegla,
} from "../../services/BancoService";
import { listarProveedores } from "../../services/CompraService";
import type { Proveedor } from "../../types/Compra";
import { getErrorMessage } from "../../utils/errors";
import { formatMoney } from "../../utils/format";
import panel from "../paneles/Paneles.module.css";
import styles from "./Banco.module.css";

const ETIQUETA_TIPO: Record<TipoRegla, string> = { destino: "Destino del gasto", proveedor: "Proveedor", sinFactura: "No lleva factura" };
const VACIA: ReglaInput = { palabra: "", tipo: "destino", destino: "", proveedorCuit: "", nota: "" };

// Lo que se escribe en las transferencias ("amarok", "taller", "medina") y cuánto se gastó en cada destino.
export default function GastosPorDestino({ anio, editar, onCambio }: { anio: number; editar: boolean; onCambio?: () => void }) {
  const { notify, confirm } = useFeedback();
  const [datos, setDatos] = useState<Datos | null>(null);
  const [reglas, setReglas] = useState<ReglaConcepto[]>([]);
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [error, setError] = useState("");
  const [modal, setModal] = useState<{ id?: string; form: ReglaInput } | null>(null);
  const [errorForm, setErrorForm] = useState("");
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const [d, r] = await Promise.all([obtenerGastosPorDestino(anio), listarReglas()]);
      setDatos(d);
      setReglas(r);
      setError("");
    } catch (e) {
      setError(getErrorMessage(e, "No se pudieron calcular los gastos por destino."));
    }
  }, [anio]);
  useEffect(() => { void cargar(); }, [cargar]);
  useEffect(() => {
    if (modal && !proveedores.length) listarProveedores().then((p) => setProveedores([...p].sort((a, b) => a.razonSocial.localeCompare(b.razonSocial)))).catch(() => undefined);
  }, [modal, proveedores.length]);

  const guardar = async () => {
    if (!modal) return;
    setGuardando(true);
    setErrorForm("");
    try {
      if (modal.id) await actualizarRegla(modal.id, modal.form);
      else await crearRegla(modal.form);
      notify({ type: "success", title: `Palabra "${modal.form.palabra}" guardada` });
      setModal(null);
      await cargar();
      onCambio?.();
    } catch (e) {
      setErrorForm(getErrorMessage(e, "No se pudo guardar."));
    } finally {
      setGuardando(false);
    }
  };

  const eliminar = async (r: ReglaConcepto) => {
    if (!(await confirm({ title: `¿Quitar la palabra "${r.palabra}"?`, message: "Los pagos con esa palabra vuelven a quedar sin asignar. No se borra ningún movimiento.", confirmLabel: "Quitar" }))) return;
    try {
      await borrarRegla(r._id);
      await cargar();
      onCambio?.();
    } catch (e) {
      notify({ type: "error", title: getErrorMessage(e, "No se pudo quitar.") });
    }
  };

  if (error) return <ErrorMessage>{error}</ErrorMessage>;
  if (!datos) return null;
  const f = modal?.form;
  const set = (c: Partial<ReglaInput>) => setModal((m) => (m ? { ...m, form: { ...m.form, ...c } } : m));

  return (
    <>
      <Card flush title="Gastos por destino" subtitle={`Lo que se pagó por transferencia en ${anio} según la palabra que escribís en el concepto (amarok, taller, medina…), más el combustible de cada vehículo.`}>
        {datos.destinos.length === 0 ? (
          <div className={panel.padded}><p className={panel.ok}>Todavía no hay palabras asignadas a un destino.</p></div>
        ) : (
          <Table caption="Gastos por destino" minWidth={620} columns={[{ label: "Destino" }, { label: "Transferencias", align: "right" }, { label: "Combustible", align: "right" }, { label: "Total", align: "right" }]}>
            {datos.destinos.map((d) => (
              <tr key={d.destino}>
                <td data-label="Destino"><strong>{d.destino}</strong></td>
                <td data-label="Transferencias" className={cell.right}>{d.pagos ? <>{formatMoney(d.transferencias)}<small className={styles.pfFecha}>{d.pagos} pagos</small></> : "—"}</td>
                <td data-label="Combustible" className={cell.right}>{d.cargas ? <>{formatMoney(d.combustible)}<small className={styles.pfFecha}>{d.cargas} cargas</small></> : "—"}</td>
                <td data-label="Total" className={`${cell.right} ${cell.strong}`}>{formatMoney(d.total)}</td>
              </tr>
            ))}
          </Table>
        )}
        <div className={panel.padded}>
          {datos.sinTexto.pagos > 0 && <p className={styles.nota}>{datos.sinTexto.pagos} transferencias ({formatMoney(datos.sinTexto.importe)}) no traen texto en el resumen del banco, así que no se pueden ubicar por palabra.</p>}
        </div>
      </Card>

      <Card
        flush
        title="Palabras de las transferencias"
        subtitle="Qué significa cada palabra que escribís en el concepto. Al cambiarlas se recalculan los gastos por destino y los pagos con su proveedor."
        actions={editar ? <Button size="sm" icon={<Plus size={16} />} onClick={() => { setErrorForm(""); setModal({ form: { ...VACIA } }); }}>Agregar palabra</Button> : undefined}
      >
        {reglas.length > 0 && (
          <Table caption="Palabras cargadas" minWidth={560} columns={[{ label: "Palabra" }, { label: "Corresponde a" }, { label: "" }]}>
            {reglas.map((r) => (
              <tr key={r._id}>
                <td data-label="Palabra"><code>{r.palabra}</code></td>
                <td data-label="Corresponde a">
                  <StatusBadge tone={r.tipo === "proveedor" ? "info" : r.tipo === "sinFactura" ? "neutral" : "success"} status={ETIQUETA_TIPO[r.tipo]} />{" "}
                  {r.tipo === "proveedor" ? `${r.proveedorNombre}${r.destino ? ` · ${r.destino}` : ""}` : r.destino}
                  {r.nota && <small className={styles.pfFecha}>{r.nota}</small>}
                </td>
                <td data-label="Acciones">
                  {editar && (
                    <div className={cell.actions}>
                      <Button variant="ghost" size="sm" iconOnly icon={<Pencil size={16} />} aria-label={`Editar ${r.palabra}`} onClick={() => { setErrorForm(""); setModal({ id: r._id, form: { palabra: r.palabra, tipo: r.tipo, destino: r.destino, proveedorCuit: r.proveedorCuit, nota: r.nota } }); }} />
                      <Button variant="ghost" size="sm" iconOnly icon={<Trash2 size={16} />} aria-label={`Quitar ${r.palabra}`} onClick={() => void eliminar(r)} />
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
        {datos.sinAsignar.length > 0 && (
          <>
            <div className={panel.padded}><strong>Palabras sin asignar</strong><p className={styles.nota}>Aparecen en tus transferencias pero todavía no dicen a qué corresponden.</p></div>
            <Table caption="Palabras sin asignar" minWidth={520} columns={[{ label: "Palabra" }, { label: "Pagos", align: "right" }, { label: "Importe", align: "right" }, { label: "" }]}>
              {datos.sinAsignar.slice(0, 40).map((s) => (
                <tr key={s.palabra}>
                  <td data-label="Palabra"><code>{s.palabra}</code><small className={styles.pfFecha}>{s.ejemplo}</small></td>
                  <td data-label="Pagos" className={cell.right}>{s.pagos}</td>
                  <td data-label="Importe" className={cell.right}>{formatMoney(s.importe)}</td>
                  <td data-label="Acciones">{editar && <Button variant="secondary" size="sm" onClick={() => { setErrorForm(""); setModal({ form: { ...VACIA, palabra: s.palabra } }); }}>Asignar</Button>}</td>
                </tr>
              ))}
            </Table>
          </>
        )}
      </Card>

      <Modal
        open={Boolean(modal)}
        title={modal?.id ? "Editar palabra" : "Agregar palabra"}
        description="Lo que escribís en el concepto de la transferencia y a qué corresponde."
        onClose={() => setModal(null)}
        locked={guardando}
        footer={(cerrar) => (
          <>
            <Button variant="secondary" onClick={cerrar} disabled={guardando}>Cancelar</Button>
            <Button onClick={() => void guardar()} loading={guardando}>Guardar</Button>
          </>
        )}
      >
        {f && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {errorForm && <ErrorMessage>{errorForm}</ErrorMessage>}
            <TextField label="Palabra" required value={f.palabra} onChange={(e) => set({ palabra: e.target.value })} hint="Tal como la escribís, por ejemplo: amarok, taller, medina. Vale también si la palabra es el comienzo (maquina → maquinas)." />
            <SelectField label="Corresponde a" value={f.tipo} onChange={(e) => set({ tipo: e.target.value as TipoRegla })}>
              <option value="destino">Destino del gasto (vehículo, máquinas, taller…)</option>
              <option value="proveedor">Un proveedor (se cruza con sus facturas)</option>
              <option value="sinFactura">No lleva factura (pase entre cuentas propias…)</option>
            </SelectField>
            {f.tipo === "proveedor" && (
              <SelectField label="Proveedor" required value={f.proveedorCuit} onChange={(e) => set({ proveedorCuit: e.target.value })} hint="Solo aparecen los que tienen facturas cargadas.">
                <option value="">Elegí el proveedor…</option>
                {proveedores.map((p) => <option key={p._id} value={p.cuit.replace(/\D/g, "")}>{p.razonSocial} · {p.cuit}</option>)}
              </SelectField>
            )}
            <TextField
              label={f.tipo === "destino" ? "Destino" : "Destino (opcional)"}
              required={f.tipo === "destino"}
              value={f.destino}
              onChange={(e) => set({ destino: e.target.value })}
              hint={f.tipo === "proveedor" ? "Si querés sumarlo a un destino, por ejemplo: Hidráulica." : "Por ejemplo: Amarok, Isuzu, Máquinas, Taller."}
            />
            <TextField label="Nota (opcional)" value={f.nota} onChange={(e) => set({ nota: e.target.value })} />
          </div>
        )}
      </Modal>
    </>
  );
}
