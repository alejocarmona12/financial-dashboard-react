import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { AYUDA_ENLACE_CORREO, Button, ErrorMessage, Modal, SelectField, TextAreaField, TextField, layout, useFeedback } from "../ui";
import type { Cliente, Persona } from "../../types/Configuracion";
import type { Orden } from "../../types/Orden";
import type { Presupuesto } from "../../types/Presupuesto";
import type { FacturaListado } from "../../services/FacturaService";
import { ALICUOTAS_IVA, CONCEPTOS_ITEM, ESTADOS_TALLER, TIPOS_TALLER, type ItemInput, type TallerInput, type TrabajoTaller } from "../../types/Taller";
import { actualizarTaller, crearTaller, proximoNumeroTaller } from "../../services/TallerService";
import { claveDe } from "../../services/ConfiguracionService";
import { getErrorMessage } from "../../utils/errors";
import { focusFirstError } from "../../utils/forms";
import { formatMoney, formatNumber, todayInputValue } from "../../utils/format";
import styles from "./Taller.module.css";

export interface CatalogosTaller {
  clientes: Cliente[];
  personas: Persona[];
  presupuestos: Presupuesto[];
  ordenes: Orden[];
  facturas: FacturaListado[];
}

interface Props {
  open: boolean;
  trabajo: TrabajoTaller | null;
  catalogos: CatalogosTaller;
  onClose: () => void;
  onSaved: () => void;
}

const FORM_ID = "form-taller";
const r2 = (n: number) => Math.round(n * 100) / 100;
const itemVacio = (concepto: ItemInput["concepto"] = "Mano de obra"): ItemInput => ({ concepto, descripcion: "", cantidad: concepto === "Mano de obra" ? "" : 1, unidad: concepto === "Mano de obra" ? "h" : "u", precioUnitario: "" });

const vacio = (): TallerInput => ({
  numero: "", fecha: todayInputValue(), clienteId: "", cliente: "", tipo: "", descripcion: "", equipo: "",
  items: [itemVacio()], alicuotaIva: "", personas: [], estado: "En curso", presupuestoId: "", ordenId: "", facturaId: "", enlaceCorreo: "", observaciones: "",
});

const desdeTrabajo = (t: TrabajoTaller): TallerInput => ({
  numero: t.numero, fecha: t.fecha.slice(0, 10), clienteId: t.clienteId ?? "", cliente: t.clienteId ? "" : t.cliente, tipo: t.tipo,
  descripcion: t.descripcion, equipo: t.equipo ?? "",
  items: t.items.map((i) => ({ concepto: i.concepto, descripcion: i.descripcion, cantidad: i.cantidad, unidad: i.unidad ?? "", precioUnitario: i.precioUnitario })),
  alicuotaIva: t.alicuotaIva, personas: t.personas, estado: t.estado, presupuestoId: t.presupuestoId ?? "", ordenId: t.ordenId ?? "", facturaId: t.facturaId ?? "",
  enlaceCorreo: t.enlaceCorreo ?? "", observaciones: t.observaciones ?? "",
});

type Errores = Partial<Record<"fecha" | "cliente" | "tipo" | "descripcion" | "items" | "alicuotaIva", string>>;

export default function ModalTaller({ open, trabajo, catalogos, onClose, onSaved }: Props) {
  const { notify } = useFeedback();
  const [form, setForm] = useState<TallerInput>(vacio);
  const [snapshot, setSnapshot] = useState("");
  const [errores, setErrores] = useState<Errores>({});
  const [errorServidor, setErrorServidor] = useState("");
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!open) return;
    const inicial = trabajo ? desdeTrabajo(trabajo) : vacio();
    setForm(inicial);
    setSnapshot(JSON.stringify(inicial));
    setErrores({});
    setErrorServidor("");
    if (!trabajo) {
      proximoNumeroTaller()
        .then((numero) => {
          setForm((prev) => (prev.numero ? prev : { ...prev, numero }));
          setSnapshot((prev) => { const o = JSON.parse(prev) as TallerInput; return JSON.stringify({ ...o, numero: o.numero || numero }); });
        })
        .catch(() => undefined);
    }
  }, [open, trabajo]);

  const set = <K extends keyof TallerInput>(campo: K, valor: TallerInput[K]) => {
    setForm((prev) => ({ ...prev, [campo]: valor }));
    setErrores((prev) => ({ ...prev, [campo === "clienteId" ? "cliente" : campo]: undefined }));
  };
  const setItem = (i: number, cambios: Partial<ItemInput>) => {
    setForm((prev) => ({ ...prev, items: prev.items.map((it, j) => (j === i ? { ...it, ...cambios } : it)) }));
    setErrores((prev) => ({ ...prev, items: undefined }));
  };
  const agregarItem = (concepto: ItemInput["concepto"]) => setForm((prev) => ({ ...prev, items: [...prev.items, itemVacio(concepto)] }));
  const quitarItem = (i: number) => setForm((prev) => ({ ...prev, items: prev.items.filter((_, j) => j !== i) }));
  const alternarPersona = (id: string) => setForm((prev) => ({ ...prev, personas: prev.personas.includes(id) ? prev.personas.filter((p) => p !== id) : [...prev.personas, id] }));

  // Vista previa; el servidor recalcula al guardar.
  const subtotal = (it: ItemInput) => r2(Number(it.cantidad || 0) * Number(it.precioUnitario || 0));
  const manoDeObra = r2(form.items.filter((i) => i.concepto === "Mano de obra").reduce((s, i) => s + subtotal(i), 0));
  const materiales = r2(form.items.filter((i) => i.concepto === "Material").reduce((s, i) => s + subtotal(i), 0));
  const neto = r2(manoDeObra + materiales);
  const iva = form.alicuotaIva === "" ? null : r2((neto * Number(form.alicuotaIva)) / 100);

  const clienteNombre = catalogos.clientes.find((c) => c._id === form.clienteId)?.nombre ?? form.cliente;
  const delCliente = <T extends { cliente: string }>(lista: T[], actual: string, id: (x: T) => string | undefined) =>
    lista.filter((x) => !clienteNombre.trim() || claveDe(x.cliente) === claveDe(clienteNombre) || id(x) === actual);
  const presupuestos = useMemo(() => delCliente(catalogos.presupuestos, form.presupuestoId, (p) => p._id), [catalogos.presupuestos, clienteNombre, form.presupuestoId]); // eslint-disable-line react-hooks/exhaustive-deps
  const ordenes = useMemo(() => delCliente(catalogos.ordenes.filter((o) => o.estado !== "Cancelada"), form.ordenId, (o) => o._id), [catalogos.ordenes, clienteNombre, form.ordenId]); // eslint-disable-line react-hooks/exhaustive-deps
  const facturas = useMemo(() => delCliente(catalogos.facturas.filter((f) => f.estado !== "Cancelada"), form.facturaId, (f) => f.id), [catalogos.facturas, clienteNombre, form.facturaId]); // eslint-disable-line react-hooks/exhaustive-deps

  const guardar = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorServidor("");
    const nuevos: Errores = {};
    if (!form.fecha) nuevos.fecha = "Fecha: completá este dato.";
    if (!form.clienteId && !form.cliente.trim()) nuevos.cliente = "Cliente: elegí uno de la lista o escribí el nombre.";
    if (!form.tipo) nuevos.tipo = "Tipo: elegí una opción.";
    if (!form.descripcion.trim()) nuevos.descripcion = "Descripción: contá qué trabajo se hizo.";
    if (!form.items.length || form.items.some((i) => !i.descripcion.trim() || i.cantidad === "" || Number(i.cantidad) <= 0 || i.precioUnitario === "") || neto <= 0)
      nuevos.items = "Completá cada ítem con descripción, cantidad y precio. El total tiene que ser mayor a cero.";
    if (form.alicuotaIva === "") nuevos.alicuotaIva = "IVA: elegí la alícuota de este trabajo.";
    setErrores(nuevos);
    if (Object.values(nuevos).some(Boolean)) {
      focusFirstError(FORM_ID);
      return;
    }
    setGuardando(true);
    try {
      if (trabajo) await actualizarTaller(trabajo._id, form);
      else await crearTaller(form);
      notify({ type: "success", title: trabajo ? "Trabajo actualizado" : "Trabajo de taller cargado" });
      onSaved();
    } catch (requestError) {
      setErrorServidor(getErrorMessage(requestError, "No se pudo guardar el trabajo."));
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
      title={trabajo ? `Trabajo ${trabajo.numero}` : "Nuevo trabajo de taller"}
      description="Tornería, mecánica agrícola o metalúrgica. Los campos con * son obligatorios."
      onClose={onClose}
      footer={(requestClose) => (
        <>
          <Button variant="secondary" onClick={requestClose} disabled={guardando}>Cancelar</Button>
          <Button type="submit" form={FORM_ID} loading={guardando}>{trabajo ? "Guardar cambios" : "Cargar trabajo"}</Button>
        </>
      )}
    >
      <form id={FORM_ID} onSubmit={guardar} noValidate className={styles.form}>
        {errorServidor && <ErrorMessage>{errorServidor}</ErrorMessage>}

        <div className={layout.formGrid}>
          <TextField label="N.º de trabajo" value={form.numero} hint="Se numera solo; podés cambiarlo." onChange={(e) => set("numero", e.target.value)} />
          <TextField label="Fecha" type="date" required value={form.fecha} error={errores.fecha} onChange={(e) => set("fecha", e.target.value)} />
          <SelectField label="Cliente" required value={form.clienteId} error={errores.cliente} onChange={(e) => set("clienteId", e.target.value)}>
            <option value="">Otro (escribir el nombre)</option>
            {catalogos.clientes.filter((c) => c.activo || c._id === form.clienteId).map((c) => <option key={c._id} value={c._id}>{c.nombre}</option>)}
          </SelectField>
          {!form.clienteId ? (
            <TextField label="Nombre del cliente" required value={form.cliente} placeholder="Cliente ocasional" onChange={(e) => set("cliente", e.target.value)} />
          ) : (
            <span aria-hidden="true" />
          )}
          <SelectField label="Tipo de trabajo" required value={form.tipo} error={errores.tipo} onChange={(e) => set("tipo", e.target.value as TallerInput["tipo"])}>
            <option value="">Elegí una opción</option>
            {TIPOS_TALLER.map((t) => <option key={t} value={t}>{t}</option>)}
          </SelectField>
          <TextField label="Equipo o pieza" value={form.equipo} placeholder="Ej.: tractor John Deere 5090, eje de podadora" onChange={(e) => set("equipo", e.target.value)} />
          <div className={layout.formFull}>
            <TextAreaField label="Descripción del trabajo" required rows={2} value={form.descripcion} error={errores.descripcion} onChange={(e) => set("descripcion", e.target.value)} />
          </div>
        </div>

        <fieldset className={styles.bloque} aria-describedby={errores.items ? "err-items" : undefined}>
          <legend>Mano de obra y materiales</legend>
          {form.items.map((it, i) => (
            <div key={i} className={styles.item}>
              <SelectField label="Concepto" value={it.concepto} onChange={(e) => setItem(i, { concepto: e.target.value as ItemInput["concepto"] })}>
                {CONCEPTOS_ITEM.map((c) => <option key={c} value={c}>{c}</option>)}
              </SelectField>
              <TextField label="Descripción" value={it.descripcion} placeholder={it.concepto === "Material" ? "Ej.: barra de acero SAE 1045" : "Ej.: torneado y soldadura"} onChange={(e) => setItem(i, { descripcion: e.target.value })} />
              <TextField label="Cantidad" type="number" min="0" step="0.01" inputMode="decimal" value={it.cantidad === "" ? "" : String(it.cantidad)} onChange={(e) => setItem(i, { cantidad: e.target.value === "" ? "" : Number(e.target.value) })} />
              <TextField label="Unidad" value={it.unidad} placeholder={it.concepto === "Mano de obra" ? "h" : "u, kg, m"} onChange={(e) => setItem(i, { unidad: e.target.value })} />
              <TextField label="Precio unitario" type="number" min="0" step="0.01" inputMode="decimal" value={it.precioUnitario === "" ? "" : String(it.precioUnitario)} onChange={(e) => setItem(i, { precioUnitario: e.target.value === "" ? "" : Number(e.target.value) })} />
              <div className={styles.subtotal}><span>Subtotal</span><strong>{formatMoney(subtotal(it), 2)}</strong></div>
              <Button variant="ghost" size="sm" iconOnly icon={<Trash2 size={16} />} aria-label={`Quitar ítem ${i + 1}`} title="Quitar" disabled={form.items.length === 1} onClick={() => quitarItem(i)} />
            </div>
          ))}
          <div className={styles.botones}>
            <Button variant="secondary" size="sm" icon={<Plus size={16} />} onClick={() => agregarItem("Mano de obra")}>Mano de obra</Button>
            <Button variant="secondary" size="sm" icon={<Plus size={16} />} onClick={() => agregarItem("Material")}>Material</Button>
          </div>
          {errores.items && <p id="err-items" className={styles.error} role="alert">{errores.items}</p>}
        </fieldset>

        <div className={layout.formGrid}>
          <SelectField label="Alícuota de IVA" required value={form.alicuotaIva === "" ? "" : String(form.alicuotaIva)} error={errores.alicuotaIva} onChange={(e) => set("alicuotaIva", e.target.value === "" ? "" : Number(e.target.value))}>
            <option value="">Elegí la alícuota</option>
            {ALICUOTAS_IVA.map((a) => <option key={a} value={a}>{a === 0 ? "0% (exento / no gravado)" : `${formatNumber(a, 1)}%`}</option>)}
          </SelectField>
          <SelectField label="Estado" value={form.estado} hint={form.facturaId ? "Con factura vinculada queda como Facturado." : undefined} onChange={(e) => set("estado", e.target.value as TallerInput["estado"])}>
            {ESTADOS_TALLER.filter((e) => e !== "Facturado" || form.facturaId).map((e) => <option key={e} value={e}>{e}</option>)}
          </SelectField>
        </div>

        <div className={styles.totales} aria-live="polite">
          <div><span>Mano de obra</span><strong>{formatMoney(manoDeObra, 2)}</strong></div>
          <div><span>Materiales</span><strong>{formatMoney(materiales, 2)}</strong></div>
          <div><span>Neto</span><strong>{formatMoney(neto, 2)}</strong></div>
          <div className={styles.destacado}><span>Total con IVA</span><strong>{iva === null ? "Elegí el IVA" : formatMoney(neto + iva, 2)}</strong></div>
        </div>

        <fieldset className={styles.bloque}>
          <legend>Quién lo hizo</legend>
          {catalogos.personas.filter((p) => p.activo || form.personas.includes(p._id)).length === 0 ? (
            <p className={styles.muted}>Cargá el personal en Configuración.</p>
          ) : (
            <div className={styles.personas}>
              {catalogos.personas.filter((p) => p.activo || form.personas.includes(p._id)).map((p) => (
                <label key={p._id} className={styles.check}>
                  <input type="checkbox" checked={form.personas.includes(p._id)} onChange={() => alternarPersona(p._id)} />
                  <span>{p.nombre}</span>
                </label>
              ))}
            </div>
          )}
        </fieldset>

        <fieldset className={styles.bloque}>
          <legend>Presupuesto, orden de compra y factura <small>(opcionales)</small></legend>
          <div className={layout.formGrid}>
            <SelectField label="Presupuesto" value={form.presupuestoId} onChange={(e) => set("presupuestoId", e.target.value)}>
              <option value="">Sin presupuesto</option>
              {presupuestos.map((p) => <option key={p._id} value={p._id}>{p.numero} · {formatMoney(p.total, 2)}</option>)}
            </SelectField>
            <SelectField label="Orden de compra del cliente" value={form.ordenId} onChange={(e) => set("ordenId", e.target.value)}>
              <option value="">Sin OC</option>
              {ordenes.map((o) => <option key={o._id} value={o._id}>{o.numero} · {formatMoney(o.total, 2)}</option>)}
            </SelectField>
            <SelectField label="Factura" value={form.facturaId} hint="También podés facturarlo desde la lista con «Facturar»." onChange={(e) => set("facturaId", e.target.value)}>
              <option value="">Sin facturar</option>
              {facturas.map((f) => <option key={f.id} value={f.id}>{f.numero} · {formatMoney(f.total, 2)}</option>)}
            </SelectField>
            <TextField label="Link al correo" type="url" inputMode="url" placeholder="https://mail.google.com/…" value={form.enlaceCorreo} hint={AYUDA_ENLACE_CORREO} onChange={(e) => set("enlaceCorreo", e.target.value)} />
          </div>
        </fieldset>

        <TextAreaField label="Observaciones" rows={2} value={form.observaciones} onChange={(e) => set("observaciones", e.target.value)} />
      </form>
    </Modal>
  );
}
