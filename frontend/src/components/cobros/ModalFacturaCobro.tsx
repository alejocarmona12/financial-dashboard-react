import { useEffect, useState } from "react";
import { AYUDA_ENLACE_CORREO, Button, ErrorMessage, Modal, SelectField, TextAreaField, TextField, layout, useFeedback } from "../ui";
import type { Cliente } from "../../types/Configuracion";
import type { Orden } from "../../types/Orden";
import type { FacturaInput } from "../../types/Cobro";
import { actualizarFactura, crearFactura } from "../../services/CobroService";
import { claveDe } from "../../services/ConfiguracionService";
import { getErrorMessage } from "../../utils/errors";
import { focusFirstError } from "../../utils/forms";
import { formatMoney, todayInputValue } from "../../utils/format";
import styles from "./Cobros.module.css";

export interface FacturaEditable {
  _id: string;
  numero: string;
  fecha: string;
  cliente: string;
  ordenId?: string;
  neto: number;
  iva: number;
  observaciones?: string;
  enlaceCorreo?: string;
  tieneCobros: boolean;
}

interface Props {
  open: boolean;
  factura: FacturaEditable | null;
  clientes: Cliente[];
  ordenes: Orden[];
  /** Valores para una factura nueva (ej. desde un trabajo de taller). */
  inicial?: Partial<FacturaInput>;
  onClose: () => void;
  onSaved: (factura?: { _id: string; numero: string }) => void;
}

const FORM_ID = "form-factura-cobro";
const vacio = (): FacturaInput => ({ numero: "", fecha: todayInputValue(), clienteId: "", ordenId: "", neto: "", iva: "", observaciones: "", enlaceCorreo: "" });

export default function ModalFacturaCobro({ open, factura, clientes, ordenes, inicial, onClose, onSaved }: Props) {
  const { notify } = useFeedback();
  const [form, setForm] = useState<FacturaInput>(vacio);
  const [snapshot, setSnapshot] = useState("");
  const [errores, setErrores] = useState<Partial<Record<keyof FacturaInput, string>>>({});
  const [errorServidor, setErrorServidor] = useState("");
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!open) return;
    const base: FacturaInput = factura
      ? {
          numero: factura.numero,
          fecha: factura.fecha.slice(0, 10),
          clienteId: clientes.find((c) => claveDe(c.nombre) === claveDe(factura.cliente))?._id ?? "",
          ordenId: factura.ordenId ?? "",
          neto: factura.neto,
          iva: factura.iva,
          observaciones: factura.observaciones ?? "",
          enlaceCorreo: factura.enlaceCorreo ?? "",
        }
      : { ...vacio(), ...inicial };
    setForm(base);
    setSnapshot(JSON.stringify(base));
    setErrores({});
    setErrorServidor("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, factura, clientes]);

  const set = <K extends keyof FacturaInput>(campo: K, valor: FacturaInput[K]) => {
    setForm((prev) => ({ ...prev, [campo]: valor }));
    setErrores((prev) => ({ ...prev, [campo]: undefined }));
  };

  const clienteNombre = clientes.find((c) => c._id === form.clienteId)?.nombre;
  const ordenesCliente = ordenes.filter((o) => o.estado !== "Cancelada" && (!clienteNombre || claveDe(o.cliente) === claveDe(clienteNombre) || o._id === form.ordenId));
  const total = form.neto === "" || form.iva === "" ? null : Math.round((Number(form.neto) + Number(form.iva)) * 100) / 100;
  const bloqueadoTotal = Boolean(factura?.tieneCobros);

  const guardar = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorServidor("");
    const nuevos: typeof errores = {};
    if (!form.numero.trim()) nuevos.numero = "N.º de factura: completá este dato.";
    if (!form.fecha) nuevos.fecha = "Fecha: completá este dato.";
    if (!form.clienteId && !form.ordenId) nuevos.clienteId = "Cliente: elegí el cliente o una orden de compra.";
    if (form.neto === "" || Number(form.neto) <= 0) nuevos.neto = "Neto: ingresá un importe mayor a cero.";
    if (form.iva === "" || Number(form.iva) < 0) nuevos.iva = "IVA: ingresá el IVA de la factura (puede ser 0).";
    setErrores(nuevos);
    if (Object.values(nuevos).some(Boolean)) {
      focusFirstError(FORM_ID);
      return;
    }
    setGuardando(true);
    try {
      const guardada = factura ? await actualizarFactura(factura._id, form) : await crearFactura(form);
      notify({ type: "success", title: factura ? "Factura actualizada" : "Factura cargada" });
      onSaved(guardada);
    } catch (requestError) {
      setErrorServidor(getErrorMessage(requestError, "No se pudo guardar la factura."));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal
      open={open}
      locked={guardando}
      dirty={snapshot !== "" && JSON.stringify(form) !== snapshot}
      title={factura ? `Factura ${factura.numero}` : "Cargar factura"}
      description="Con los importes tal como figuran en la factura emitida. La orden de compra es opcional."
      onClose={onClose}
      footer={(requestClose) => (
        <>
          <Button variant="secondary" onClick={requestClose} disabled={guardando}>Cancelar</Button>
          <Button type="submit" form={FORM_ID} loading={guardando}>{factura ? "Guardar cambios" : "Cargar factura"}</Button>
        </>
      )}
    >
      <form id={FORM_ID} onSubmit={guardar} noValidate className={layout.formGrid}>
        {errorServidor && <div className={layout.formFull}><ErrorMessage>{errorServidor}</ErrorMessage></div>}
        <TextField label="N.º de factura" required placeholder="A-00003-00000387" value={form.numero} error={errores.numero} onChange={(e) => set("numero", e.target.value)} />
        <TextField label="Fecha" type="date" required value={form.fecha} error={errores.fecha} onChange={(e) => set("fecha", e.target.value)} />
        <SelectField label="Cliente" value={form.clienteId} error={errores.clienteId} onChange={(e) => set("clienteId", e.target.value)}>
          <option value="">Elegí un cliente</option>
          {clientes.filter((c) => c.activo || c._id === form.clienteId).map((c) => <option key={c._id} value={c._id}>{c.nombre}</option>)}
        </SelectField>
        <SelectField label="Orden de compra" value={form.ordenId} hint="Si todavía no sabés a qué OC corresponde, dejala vacía." onChange={(e) => set("ordenId", e.target.value)}>
          <option value="">Sin orden de compra</option>
          {ordenesCliente.map((o) => <option key={o._id} value={o._id}>{o.numero} · {formatMoney(o.total, 2)}</option>)}
        </SelectField>
        <TextField label="Neto" type="number" min="0" step="0.01" inputMode="decimal" required disabled={bloqueadoTotal} value={form.neto === "" ? "" : String(form.neto)} error={errores.neto} onChange={(e) => set("neto", e.target.value === "" ? "" : Number(e.target.value))} />
        <TextField label="IVA" type="number" min="0" step="0.01" inputMode="decimal" required disabled={bloqueadoTotal} hint={bloqueadoTotal ? "Tiene cobros: los importes no se pueden cambiar." : "Como figura en la factura."} value={form.iva === "" ? "" : String(form.iva)} error={errores.iva} onChange={(e) => set("iva", e.target.value === "" ? "" : Number(e.target.value))} />
        <div className={`${layout.formFull} ${styles.totales}`}>
          <div className={styles.destacado}><span>Total</span><strong>{total === null ? "—" : formatMoney(total, 2)}</strong></div>
        </div>
        <div className={layout.formFull}>
          <TextField label="Link al correo con el PDF de la factura" type="url" inputMode="url" placeholder="https://mail.google.com/…" value={form.enlaceCorreo} onChange={(e) => set("enlaceCorreo", e.target.value)} hint={AYUDA_ENLACE_CORREO} />
        </div>
        <div className={layout.formFull}>
          <TextAreaField label="Observaciones" rows={2} value={form.observaciones} onChange={(e) => set("observaciones", e.target.value)} />
        </div>
      </form>
    </Modal>
  );
}
