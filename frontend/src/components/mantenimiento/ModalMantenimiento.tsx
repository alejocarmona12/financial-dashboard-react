import { useEffect, useState } from "react";
import { AYUDA_ENLACE_CORREO, Button, ErrorMessage, Modal, SelectField, TextAreaField, TextField, layout, useFeedback } from "../ui";
import type { Maquina, Persona } from "../../types/Configuracion";
import { TIPOS_MANTENIMIENTO, type Mantenimiento, type MantenimientoInput } from "../../types/Mantenimiento";
import { actualizarMantenimiento, crearMantenimiento } from "../../services/MantenimientoService";
import { getErrorMessage } from "../../utils/errors";
import { focusFirstError } from "../../utils/forms";
import { todayInputValue } from "../../utils/format";
import styles from "./Mantenimiento.module.css";

interface Props {
  open: boolean;
  mantenimiento: Mantenimiento | null;
  maquinaInicial?: string;
  maquinas: Maquina[];
  personas: Persona[];
  proveedores: string[];
  onClose: () => void;
  onSaved: () => void;
}

const FORM_ID = "form-mantenimiento";
type Errores = Partial<Record<"fecha" | "maquinaId" | "tipo" | "descripcion" | "importe", string>>;

const vacio = (maquinaId = ""): MantenimientoInput => ({ fecha: todayInputValue(), maquinaId, tipo: "", descripcion: "", horasUso: "", proveedor: "", comprobante: "", importe: "", hasIVA: false, personas: [], enlaceCorreo: "", observaciones: "" });

const desde = (m: Mantenimiento): MantenimientoInput => ({
  fecha: m.fecha.slice(0, 10), maquinaId: m.maquinaId, tipo: m.tipo, descripcion: m.descripcion, horasUso: m.horasUso ?? "",
  proveedor: m.proveedor ?? "", comprobante: m.comprobante ?? "", importe: m.importe, hasIVA: m.hasIVA, personas: m.personas,
  enlaceCorreo: m.enlaceCorreo ?? "", observaciones: m.observaciones ?? "",
});

export default function ModalMantenimiento({ open, mantenimiento, maquinaInicial, maquinas, personas, proveedores, onClose, onSaved }: Props) {
  const { notify } = useFeedback();
  const [form, setForm] = useState<MantenimientoInput>(vacio);
  const [snapshot, setSnapshot] = useState("");
  const [errores, setErrores] = useState<Errores>({});
  const [errorServidor, setErrorServidor] = useState("");
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!open) return;
    const inicial = mantenimiento ? desde(mantenimiento) : vacio(maquinaInicial);
    setForm(inicial);
    setSnapshot(JSON.stringify(inicial));
    setErrores({});
    setErrorServidor("");
  }, [open, mantenimiento, maquinaInicial]);

  const set = <K extends keyof MantenimientoInput>(campo: K, valor: MantenimientoInput[K]) => {
    setForm((prev) => ({ ...prev, [campo]: valor }));
    setErrores((prev) => ({ ...prev, [campo]: undefined }));
  };
  const alternarPersona = (id: string) => setForm((prev) => ({ ...prev, personas: prev.personas.includes(id) ? prev.personas.filter((p) => p !== id) : [...prev.personas, id] }));

  const guardar = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorServidor("");
    const nuevos: Errores = {};
    if (!form.fecha) nuevos.fecha = "Fecha: completá este dato.";
    if (!form.maquinaId) nuevos.maquinaId = "Máquina: elegí una opción.";
    if (!form.tipo) nuevos.tipo = "Tipo: elegí una opción.";
    if (!form.descripcion.trim()) nuevos.descripcion = "Qué se hizo: completá este dato.";
    if (form.importe === "" || Number(form.importe) <= 0) nuevos.importe = "Importe: ingresá lo que se pagó.";
    setErrores(nuevos);
    if (Object.values(nuevos).some(Boolean)) {
      focusFirstError(FORM_ID);
      return;
    }
    setGuardando(true);
    try {
      if (mantenimiento) await actualizarMantenimiento(mantenimiento._id, form);
      else await crearMantenimiento(form);
      notify({ type: "success", title: mantenimiento ? "Mantenimiento actualizado" : "Mantenimiento registrado", message: "Quedó también como gasto en Finanzas." });
      onSaved();
    } catch (requestError) {
      setErrorServidor(getErrorMessage(requestError, "No se pudo guardar el mantenimiento."));
    } finally {
      setGuardando(false);
    }
  };

  const maquinasVisibles = maquinas.filter((m) => m.activo || m._id === form.maquinaId);
  const personasVisibles = personas.filter((p) => p.activo || form.personas.includes(p._id));

  return (
    <Modal
      open={open}
      size="lg"
      locked={guardando}
      dirty={snapshot !== "" && JSON.stringify(form) !== snapshot}
      title={mantenimiento ? "Editar mantenimiento" : "Registrar mantenimiento"}
      description="Repuestos, reparaciones o services de una máquina. Se registra también como gasto."
      onClose={onClose}
      footer={(requestClose) => (
        <>
          <Button variant="secondary" onClick={requestClose} disabled={guardando}>Cancelar</Button>
          <Button type="submit" form={FORM_ID} loading={guardando}>{mantenimiento ? "Guardar cambios" : "Registrar"}</Button>
        </>
      )}
    >
      <form id={FORM_ID} onSubmit={guardar} noValidate className={layout.formGrid}>
        {errorServidor && <div className={layout.formFull}><ErrorMessage>{errorServidor}</ErrorMessage></div>}
        <SelectField label="Máquina" required value={form.maquinaId} error={errores.maquinaId} onChange={(e) => set("maquinaId", e.target.value)}>
          <option value="">Elegí la máquina</option>
          {maquinasVisibles.map((m) => <option key={m._id} value={m._id}>{m.nombre}{m.patente && !m.nombre.includes(m.patente) ? ` (${m.patente})` : ""}</option>)}
        </SelectField>
        <TextField label="Fecha" type="date" required value={form.fecha} error={errores.fecha} onChange={(e) => set("fecha", e.target.value)} />
        <SelectField label="Tipo" required value={form.tipo} error={errores.tipo} onChange={(e) => set("tipo", e.target.value as MantenimientoInput["tipo"])}>
          <option value="">Elegí una opción</option>
          {TIPOS_MANTENIMIENTO.map((t) => <option key={t} value={t}>{t}</option>)}
        </SelectField>
        <TextField label="Horas de uso (horómetro)" type="number" min="0" step="1" inputMode="numeric" value={form.horasUso === "" ? "" : String(form.horasUso)} hint="Opcional." onChange={(e) => set("horasUso", e.target.value === "" ? "" : Number(e.target.value))} />
        <div className={layout.formFull}>
          <TextAreaField label="Qué se hizo" required rows={2} value={form.descripcion} error={errores.descripcion} placeholder="Ej.: cambio de cuchillas y rodamientos del cabezal" onChange={(e) => set("descripcion", e.target.value)} />
        </div>
        <TextField label="Proveedor" list="proveedores-mantenimiento" value={form.proveedor} placeholder="Dónde se compró (ej. Autino)" onChange={(e) => set("proveedor", e.target.value)} />
        <datalist id="proveedores-mantenimiento">{proveedores.map((p) => <option key={p} value={p} />)}</datalist>
        <TextField label="N.º de factura" value={form.comprobante} placeholder="Ej. A-0003-00012345" onChange={(e) => set("comprobante", e.target.value)} />
        <TextField label="Importe pagado" type="number" min="0" step="0.01" inputMode="decimal" required value={form.importe === "" ? "" : String(form.importe)} error={errores.importe} onChange={(e) => set("importe", e.target.value === "" ? "" : Number(e.target.value))} />
        <SelectField label="IVA" value={form.hasIVA ? "si" : "no"} onChange={(e) => set("hasIVA", e.target.value === "si")}>
          <option value="no">Sin IVA discriminado</option>
          <option value="si">Incluye IVA</option>
        </SelectField>
        {personasVisibles.length > 0 && (
          <fieldset className={`${layout.formFull} ${styles.bloque}`}>
            <legend>Quién lo hizo <small>(opcional)</small></legend>
            <div className={styles.personas}>
              {personasVisibles.map((p) => (
                <label key={p._id} className={styles.check}>
                  <input type="checkbox" checked={form.personas.includes(p._id)} onChange={() => alternarPersona(p._id)} />
                  <span>{p.nombre}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <div className={layout.formFull}>
          <TextField label="Link al correo con la factura" type="url" inputMode="url" placeholder="https://mail.google.com/…" value={form.enlaceCorreo} hint={AYUDA_ENLACE_CORREO} onChange={(e) => set("enlaceCorreo", e.target.value)} />
        </div>
        <div className={layout.formFull}>
          <TextAreaField label="Observaciones" rows={2} value={form.observaciones} onChange={(e) => set("observaciones", e.target.value)} />
        </div>
      </form>
    </Modal>
  );
}
