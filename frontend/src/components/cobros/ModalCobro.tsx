import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { AYUDA_ENLACE_CORREO, Button, ErrorMessage, Modal, SelectField, TextAreaField, TextField, layout, useFeedback } from "../ui";
import type { Cliente, CuentaBancaria, TipoRetencion } from "../../types/Configuracion";
import { MEDIOS_PAGO, TIPOS_CHEQUE, TIPOS_RETENCION, type Cheque, type Cobro, type CobroInput, type FacturaPendiente, type MedioPago, type RetencionCobro } from "../../types/Cobro";
import { actualizarCobro, crearCobro } from "../../services/CobroService";
import { claveDe } from "../../services/ConfiguracionService";
import { getErrorMessage } from "../../utils/errors";
import { focusFirstError } from "../../utils/forms";
import { formatDate, formatMoney, todayInputValue } from "../../utils/format";
import styles from "./Cobros.module.css";

export interface CatalogosCobro {
  clientes: Cliente[];
  cuentas: CuentaBancaria[];
  tiposRetencion: TipoRetencion[];
  /** Todas las facturas no canceladas, con su saldo. */
  facturas: FacturaPendiente[];
}

interface Props {
  open: boolean;
  /** Cobro a editar (con aplicaciones y retenciones), o null para uno nuevo. */
  cobro: Cobro | null;
  /** Factura a preseleccionar en un cobro nuevo. */
  facturaInicial?: string;
  catalogos: CatalogosCobro;
  onClose: () => void;
  onSaved: () => void;
}

const FORM_ID = "form-cobro";
const r2 = (n: number) => Math.round(n * 100) / 100;
const num = (v: number | "" | undefined) => (v === "" || v === undefined ? 0 : Number(v));

const vacio = (): CobroInput => ({
  numeroOrdenPago: "", clienteId: "", fecha: todayInputValue(), estado: "Acreditado", fechaAcreditacion: todayInputValue(),
  medioPago: "Transferencia", cheques: [], cuentaId: "", aplicaciones: [], retenciones: [], otrosDescuentos: "", transferencia: "", observaciones: "", enlaceCorreo: "",
});

const desdeCobro = (c: Cobro, clientes: Cliente[]): CobroInput => ({
  numeroOrdenPago: c.numeroOrdenPago,
  clienteId: c.clienteId ?? clientes.find((x) => claveDe(x.nombre) === claveDe(c.cliente))?._id ?? "",
  fecha: c.fecha.slice(0, 10),
  estado: c.estado,
  fechaAcreditacion: c.fechaAcreditacion ? c.fechaAcreditacion.slice(0, 10) : todayInputValue(),
  medioPago: c.medioPago ?? "Transferencia",
  cheques: (c.cheques ?? []).map((ch) => ({ ...ch, fechaPago: ch.fechaPago.slice(0, 10), fechaEstado: ch.fechaEstado ? ch.fechaEstado.slice(0, 10) : undefined })),
  cuentaId: c.cuentaId ?? "",
  aplicaciones: c.aplicaciones.map((a) => ({ facturaId: a.facturaId, importe: a.importe })),
  retenciones: (c.retenciones ?? []).map((r) => ({ ...r, fecha: r.fecha ? r.fecha.slice(0, 10) : undefined, facturaId: r.facturaId ?? "" })),
  otrosDescuentos: c.otrosDescuentos || "",
  transferencia: "",
  observaciones: c.observaciones ?? "",
  enlaceCorreo: c.enlaceCorreo ?? "",
});

export default function ModalCobro({ open, cobro, facturaInicial, catalogos, onClose, onSaved }: Props) {
  const { notify } = useFeedback();
  const [form, setForm] = useState<CobroInput>(vacio);
  const [snapshot, setSnapshot] = useState("");
  const [errores, setErrores] = useState<Partial<Record<"numeroOrdenPago" | "fecha" | "fechaAcreditacion" | "aplicaciones", string>>>({});
  const [errorServidor, setErrorServidor] = useState("");
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!open) return;
    let inicial = cobro ? desdeCobro(cobro, catalogos.clientes) : vacio();
    if (!cobro && facturaInicial) {
      const f = catalogos.facturas.find((x) => x._id === facturaInicial);
      if (f) {
        const cliente = catalogos.clientes.find((c) => claveDe(c.nombre) === claveDe(f.cliente));
        inicial = { ...inicial, clienteId: cliente?._id ?? "", aplicaciones: [{ facturaId: f._id, importe: f.saldo }] };
      }
    }
    if (!cobro && catalogos.cuentas.length === 1) inicial.cuentaId = catalogos.cuentas[0]._id;
    setForm(inicial);
    setSnapshot(JSON.stringify(inicial));
    setErrores({});
    setErrorServidor("");
    // Solo al abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, cobro, facturaInicial]);

  const set = <K extends keyof CobroInput>(campo: K, valor: CobroInput[K]) => {
    setForm((prev) => ({ ...prev, [campo]: valor }));
    setErrores((prev) => ({ ...prev, [campo]: undefined }));
  };

  // Lo ya aplicado por este mismo cobro vuelve a estar disponible al editar.
  const aplicadoOriginal = useMemo(() => new Map((cobro?.aplicaciones ?? []).map((a) => [a.facturaId, a.importe])), [cobro]);
  const disponible = (f: FacturaPendiente) => r2(f.saldo + (aplicadoOriginal.get(f._id) ?? 0));

  const clienteNombre = catalogos.clientes.find((c) => c._id === form.clienteId)?.nombre;
  const facturasVisibles = useMemo(() => {
    const aplicadas = new Set(form.aplicaciones.map((a) => a.facturaId));
    return catalogos.facturas.filter((f) => {
      if (aplicadas.has(f._id)) return true;
      if (disponible(f) <= 0.009) return false;
      return !clienteNombre || claveDe(f.cliente) === claveDe(clienteNombre);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalogos.facturas, form.aplicaciones, clienteNombre, aplicadoOriginal]);

  const importeDe = (facturaId: string) => form.aplicaciones.find((a) => a.facturaId === facturaId)?.importe;
  const alternarFactura = (f: FacturaPendiente) => {
    setErrores((prev) => ({ ...prev, aplicaciones: undefined }));
    setForm((prev) => {
      const existe = prev.aplicaciones.some((a) => a.facturaId === f._id);
      const aplicaciones = existe ? prev.aplicaciones.filter((a) => a.facturaId !== f._id) : [...prev.aplicaciones, { facturaId: f._id, importe: disponible(f) }];
      const retenciones = existe ? prev.retenciones.map((r) => (r.facturaId === f._id ? { ...r, facturaId: "" } : r)) : prev.retenciones;
      return { ...prev, aplicaciones, retenciones };
    });
  };
  const setImporte = (facturaId: string, valor: number | "") =>
    setForm((prev) => ({ ...prev, aplicaciones: prev.aplicaciones.map((a) => (a.facturaId === facturaId ? { ...a, importe: valor } : a)) }));

  const setRetencion = (i: number, cambios: Partial<RetencionCobro>) =>
    setForm((prev) => ({ ...prev, retenciones: prev.retenciones.map((r, j) => (j === i ? { ...r, ...cambios } : r)) }));
  const agregarRetencion = () => setForm((prev) => ({ ...prev, retenciones: [...prev.retenciones, { tipo: "IIBB", importe: "", certificado: "", facturaId: "" }] }));
  const quitarRetencion = (i: number) => setForm((prev) => ({ ...prev, retenciones: prev.retenciones.filter((_, j) => j !== i) }));

  const setCheque = (i: number, cambios: Partial<Cheque>) =>
    setForm((prev) => ({ ...prev, cheques: prev.cheques.map((c, j) => (j === i ? { ...c, ...cambios } : c)) }));
  const agregarCheque = () =>
    setForm((prev) => ({ ...prev, cheques: [...prev.cheques, { tipo: "E-cheq", numero: "", banco: "", librador: clienteNombre ?? "", fechaPago: prev.fecha || todayInputValue(), importe: prev.cheques.length ? "" : r2(transferencia), estado: "En cartera" }] }));
  const quitarCheque = (i: number) => setForm((prev) => ({ ...prev, cheques: prev.cheques.filter((_, j) => j !== i) }));
  const cambiarMedio = (medio: MedioPago) =>
    setForm((prev) => ({ ...prev, medioPago: medio, cheques: medio === "Cheque" && !prev.cheques.length ? [{ tipo: "E-cheq", numero: "", banco: "", librador: clienteNombre ?? "", fechaPago: prev.fecha || todayInputValue(), importe: r2(transferencia), estado: "En cartera" }] : prev.cheques }));

  // Vista previa; el servidor vuelve a calcular y valida al guardar.
  const bruto = r2(form.aplicaciones.reduce((s, a) => s + num(a.importe), 0));
  const retenido = r2(form.retenciones.reduce((s, r) => s + num(r.importe), 0));
  const descuentos = r2(retenido + num(form.otrosDescuentos));
  const transferencia = r2(bruto - descuentos);
  const sumaCheques = r2(form.cheques.reduce((s, c) => s + num(c.importe), 0));
  const control = form.medioPago === "Cheque" ? (form.cheques.length ? r2(sumaCheques - transferencia) : null) : form.transferencia === "" ? null : r2(num(form.transferencia) - transferencia);
  const enBanco = form.medioPago === "Transferencia";
  const netoLabel = enBanco ? "Transferencia" : form.medioPago === "Cheque" ? "Neto en cheques" : "Neto en efectivo";

  const opcionesRetencion = catalogos.tiposRetencion.filter((t) => t.activo);
  const facturaNumero = new Map(catalogos.facturas.map((f) => [f._id, f.numero]));

  const guardar = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorServidor("");
    const nuevos: typeof errores = {};
    if (!form.numeroOrdenPago.trim()) nuevos.numeroOrdenPago = "N.º de orden de pago: completá este dato.";
    if (!form.fecha) nuevos.fecha = "Fecha de pago: completá este dato.";
    if (form.estado === "Acreditado" && !form.fechaAcreditacion) nuevos.fechaAcreditacion = "Fecha de acreditación: completá este dato.";
    if (bruto <= 0) nuevos.aplicaciones = "Elegí al menos una factura e indicá cuánto paga de cada una.";
    if (form.medioPago === "Cheque" && (!form.cheques.length || form.cheques.some((c) => num(c.importe) <= 0 || !c.fechaPago))) nuevos.aplicaciones = nuevos.aplicaciones ?? "Completá el importe y la fecha de pago de cada cheque.";
    if (form.medioPago === "Cheque" && form.cheques.length && Math.abs(sumaCheques - transferencia) > 0.009) nuevos.aplicaciones = nuevos.aplicaciones ?? `Los cheques suman ${formatMoney(sumaCheques, 2)} y el neto es ${formatMoney(transferencia, 2)}.`;
    setErrores(nuevos);
    if (Object.values(nuevos).some(Boolean)) {
      focusFirstError(FORM_ID);
      return;
    }
    setGuardando(true);
    try {
      if (cobro) await actualizarCobro(cobro._id, form);
      else await crearCobro(form);
      notify({ type: "success", title: cobro ? "Orden de pago actualizada" : "Orden de pago registrada" });
      onSaved();
    } catch (requestError) {
      setErrorServidor(getErrorMessage(requestError, "No se pudo guardar la orden de pago."));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal
      open={open}
      size="lg"
      locked={guardando}
      dirty={snapshot !== "" && JSON.stringify(form) !== snapshot}
      title={cobro ? `Orden de pago ${cobro.numeroOrdenPago}` : "Registrar orden de pago"}
      description="Lo que pagó el cliente: facturas que cancela, retenciones, y cómo pagó el neto (transferencia, cheques o efectivo)."
      onClose={onClose}
      footer={(requestClose) => (
        <>
          <Button variant="secondary" onClick={requestClose} disabled={guardando}>Cancelar</Button>
          <Button type="submit" form={FORM_ID} loading={guardando}>{cobro ? "Guardar cambios" : "Registrar"}</Button>
        </>
      )}
    >
      <form id={FORM_ID} onSubmit={guardar} noValidate className={styles.form}>
        {errorServidor && <ErrorMessage>{errorServidor}</ErrorMessage>}

        <div className={layout.formGrid}>
          <TextField label="N.º de orden de pago" required placeholder="A-0000-00139786" value={form.numeroOrdenPago} error={errores.numeroOrdenPago} onChange={(e) => set("numeroOrdenPago", e.target.value)} />
          <SelectField label="Cliente" value={form.clienteId} hint="Filtra las facturas de abajo." onChange={(e) => set("clienteId", e.target.value)}>
            <option value="">Todos</option>
            {catalogos.clientes.filter((c) => c.activo || c._id === form.clienteId).map((c) => <option key={c._id} value={c._id}>{c.nombre}</option>)}
          </SelectField>
          <TextField label="Fecha de pago" type="date" required value={form.fecha} error={errores.fecha} onChange={(e) => set("fecha", e.target.value)} />
          <SelectField label="Medio de pago" value={form.medioPago} onChange={(e) => cambiarMedio(e.target.value as MedioPago)}>
            {MEDIOS_PAGO.map((m) => <option key={m} value={m}>{m === "Cheque" ? "Cheques (e-cheq o físicos)" : m}</option>)}
          </SelectField>
          <SelectField label="Estado" value={form.estado} onChange={(e) => set("estado", e.target.value as CobroInput["estado"])}>
            <option value="Acreditado">{enBanco ? "Acreditado en banco" : "Recibido"}</option>
            <option value="Pendiente">{enBanco ? "Pendiente de acreditación" : "Pendiente de recibir"}</option>
            <option value="Cancelado">Cancelado</option>
          </SelectField>
          {form.estado === "Acreditado" && (
            <TextField label={enBanco ? "Fecha de acreditación" : "Fecha en que se recibió"} type="date" required value={form.fechaAcreditacion} error={errores.fechaAcreditacion} onChange={(e) => set("fechaAcreditacion", e.target.value)} />
          )}
          {enBanco && (
            <SelectField label="Cuenta bancaria" value={form.cuentaId} onChange={(e) => set("cuentaId", e.target.value)}>
              <option value="">Sin especificar</option>
              {catalogos.cuentas.filter((c) => c.activo || c._id === form.cuentaId).map((c) => <option key={c._id} value={c._id}>{c.banco} {c.numero}</option>)}
            </SelectField>
          )}
        </div>

        <fieldset className={styles.bloque} aria-describedby={errores.aplicaciones ? "err-aplicaciones" : undefined}>
          <legend>Facturas que paga</legend>
          {facturasVisibles.length === 0 ? (
            <p className={styles.muted}>{clienteNombre ? `No hay facturas de ${clienteNombre} con saldo.` : "No hay facturas con saldo por cobrar."} Cargalas en la pestaña Facturas.</p>
          ) : (
            <ul className={styles.aplicaciones}>
              {facturasVisibles.map((f) => {
                const marcada = importeDe(f._id) !== undefined;
                return (
                  <li key={f._id} className={marcada ? styles.marcada : undefined}>
                    <label className={styles.check}>
                      <input type="checkbox" checked={marcada} onChange={() => alternarFactura(f)} />
                      <span>
                        <strong className={styles.mono}>{f.numero}</strong>
                        <small>{formatDate(f.fecha)} · {f.cliente} · total {formatMoney(f.total, 2)} · disponible {formatMoney(disponible(f), 2)}</small>
                      </span>
                    </label>
                    {marcada && (
                      <input
                        className={styles.importe}
                        type="number"
                        min="0"
                        step="0.01"
                        inputMode="decimal"
                        aria-label={`Importe que paga de la factura ${f.numero}`}
                        value={importeDe(f._id) === "" ? "" : String(importeDe(f._id))}
                        onWheel={(e) => e.currentTarget.blur()}
                        onChange={(e) => setImporte(f._id, e.target.value === "" ? "" : Number(e.target.value))}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {errores.aplicaciones && <p id="err-aplicaciones" className={styles.error} role="alert">{errores.aplicaciones}</p>}
        </fieldset>

        <fieldset className={styles.bloque}>
          <legend>Retenciones <small>(una por certificado)</small></legend>
          {form.retenciones.length === 0 && <p className={styles.muted}>Sin retenciones.</p>}
          {form.retenciones.map((r, i) => (
            <div key={i} className={styles.retencion}>
              <SelectField
                label="Impuesto"
                value={r.tipoRetencionId ? `cat:${r.tipoRetencionId}` : r.tipo}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v.startsWith("cat:")) {
                    const t = opcionesRetencion.find((x) => x._id === v.slice(4));
                    setRetencion(i, { tipoRetencionId: t?._id, tipo: (t?.impuesto as RetencionCobro["tipo"]) ?? "Otros" });
                  } else setRetencion(i, { tipoRetencionId: undefined, tipo: v as RetencionCobro["tipo"] });
                }}
              >
                {opcionesRetencion.length > 0 && (
                  <optgroup label="De Configuración">
                    {opcionesRetencion.map((t) => <option key={t._id} value={`cat:${t._id}`}>{t.nombre}</option>)}
                  </optgroup>
                )}
                <optgroup label="Impuesto">
                  {TIPOS_RETENCION.map((t) => <option key={t} value={t}>{t}</option>)}
                </optgroup>
              </SelectField>
              <TextField label="Certificado" value={r.certificado ?? ""} placeholder="0000-00051680" onChange={(e) => setRetencion(i, { certificado: e.target.value })} />
              <SelectField label="Factura" value={r.facturaId ?? ""} onChange={(e) => setRetencion(i, { facturaId: e.target.value })}>
                <option value="">Toda la OP</option>
                {form.aplicaciones.map((a) => <option key={a.facturaId} value={a.facturaId}>{facturaNumero.get(a.facturaId) ?? "Factura"}</option>)}
              </SelectField>
              <TextField label="Importe" type="number" min="0" step="0.01" inputMode="decimal" value={r.importe === "" ? "" : String(r.importe)} onChange={(e) => setRetencion(i, { importe: e.target.value === "" ? "" : Number(e.target.value) })} />
              <Button variant="ghost" size="sm" iconOnly icon={<Trash2 size={16} />} aria-label={`Quitar retención ${i + 1}`} title="Quitar" onClick={() => quitarRetencion(i)} />
            </div>
          ))}
          <div><Button variant="secondary" size="sm" icon={<Plus size={16} />} onClick={agregarRetencion}>Agregar retención</Button></div>
        </fieldset>

        {form.medioPago === "Cheque" && (
          <fieldset className={styles.bloque}>
            <legend>Cheques recibidos</legend>
            {form.cheques.map((c, i) => (
              <div key={c._id ?? i} className={styles.cheque}>
                <SelectField label="Tipo" value={c.tipo} onChange={(e) => setCheque(i, { tipo: e.target.value as Cheque["tipo"] })}>
                  {TIPOS_CHEQUE.map((t) => <option key={t} value={t}>{t}</option>)}
                </SelectField>
                <TextField label="Número" value={c.numero} onChange={(e) => setCheque(i, { numero: e.target.value })} />
                <TextField label="Banco" value={c.banco} placeholder="Galicia, Nación…" onChange={(e) => setCheque(i, { banco: e.target.value })} />
                <TextField label="Librador" value={c.librador} hint="Quién firma el cheque." onChange={(e) => setCheque(i, { librador: e.target.value })} />
                <TextField label="Fecha de pago" type="date" required value={c.fechaPago} onChange={(e) => setCheque(i, { fechaPago: e.target.value })} />
                <TextField label="Importe" type="number" min="0" step="0.01" inputMode="decimal" required value={c.importe === "" ? "" : String(c.importe)} onChange={(e) => setCheque(i, { importe: e.target.value === "" ? "" : Number(e.target.value) })} />
                <div className={styles.chequeEstado}>
                  <small>{c.estado}{c.destino ? ` · ${c.destino}` : ""}</small>
                  <Button variant="ghost" size="sm" iconOnly icon={<Trash2 size={16} />} aria-label={`Quitar cheque ${i + 1}`} title="Quitar" onClick={() => quitarCheque(i)} />
                </div>
              </div>
            ))}
            <div><Button variant="secondary" size="sm" icon={<Plus size={16} />} onClick={agregarCheque}>Agregar cheque</Button></div>
            <p className={styles.muted}>Después, en la pestaña Cheques, marcás si lo endosaste, lo cambiaste en una financiera o lo depositaste.</p>
          </fieldset>
        )}

        <div className={layout.formGrid}>
          <TextField label="Otros descuentos" type="number" min="0" step="0.01" inputMode="decimal" value={form.otrosDescuentos === "" ? "" : String(form.otrosDescuentos)} onChange={(e) => set("otrosDescuentos", e.target.value === "" ? "" : Number(e.target.value))} />
          {enBanco && <TextField
            label="Transferencia según el banco"
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            hint="Opcional: para controlar que bruto − descuentos dé lo que entró."
            value={form.transferencia === "" ? "" : String(form.transferencia)}
            onChange={(e) => set("transferencia", e.target.value === "" ? "" : Number(e.target.value))}
          />}
        </div>

        <div className={styles.totales} aria-live="polite">
          <div><span>Bruto</span><strong>{formatMoney(bruto, 2)}</strong></div>
          <div><span>Retenciones y descuentos</span><strong>− {formatMoney(descuentos, 2)}</strong></div>
          <div className={styles.destacado}><span>{netoLabel}</span><strong className={transferencia < 0 ? styles.negativo : undefined}>{formatMoney(transferencia, 2)}</strong></div>
          {control !== null && (
            <div><span>Control</span><strong className={Math.abs(control) > 0.009 ? styles.negativo : styles.ok}>{Math.abs(control) > 0.009 ? `Diferencia ${formatMoney(control, 2)}` : "$ 0,00 ✓"}</strong></div>
          )}
        </div>

        <TextField label="Link al correo con la OP y los certificados" type="url" inputMode="url" placeholder="https://mail.google.com/…" value={form.enlaceCorreo} onChange={(e) => set("enlaceCorreo", e.target.value)} hint={AYUDA_ENLACE_CORREO} />
        <TextAreaField label="Observaciones" rows={2} value={form.observaciones} onChange={(e) => set("observaciones", e.target.value)} />
      </form>
    </Modal>
  );
}
