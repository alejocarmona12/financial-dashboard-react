import { useEffect, useMemo, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Button, ErrorMessage, Modal, SelectField, TextAreaField, TextField, layout, useFeedback } from "../ui";
import type { Cliente, Finca, Maquina, Persona, TipoLabor } from "../../types/Configuracion";
import type { Orden } from "../../types/Orden";
import type { Tarifa, Trabajo, TrabajoInput } from "../../types/Trabajo";
import { actualizarTrabajo, crearTrabajo, obtenerTarifa } from "../../services/TrabajoService";
import { claveDe } from "../../services/ConfiguracionService";
import { getErrorMessage } from "../../utils/errors";
import { focusFirstError } from "../../utils/forms";
import { formatMoney, formatNumber, todayInputValue } from "../../utils/format";
import styles from "./Trabajos.module.css";

export interface Catalogos {
  clientes: Cliente[];
  fincas: Finca[];
  labores: TipoLabor[];
  personas: Persona[];
  maquinas: Maquina[];
  ordenes: Orden[];
}

interface Props {
  open: boolean;
  trabajo: Trabajo | null;
  catalogos: Catalogos;
  onClose: () => void;
  onSaved: () => void;
}

type Errores = Partial<Record<keyof TrabajoInput, string>>;

const FORM_ID = "form-trabajo";

const vacio = (): TrabajoInput => ({ fecha: todayInputValue(), fincaId: "", laborId: "", cantidadPlantas: "", maquinaId: "", equipo: [], ordenId: "", observaciones: "" });

const desdeTrabajo = (t: Trabajo): TrabajoInput => ({
  fecha: t.fecha ? t.fecha.slice(0, 10) : todayInputValue(),
  fincaId: t.fincaId ?? "",
  laborId: t.laborId ?? "",
  cantidadPlantas: t.cantidadPlantas,
  maquinaId: t.maquinaId ?? "",
  equipo: (t.equipo ?? []).map((m) => m.personaId),
  ordenId: t.ordenId ?? "",
  observaciones: t.observaciones ?? "",
});

export default function ModalTrabajo({ open, trabajo, catalogos, onClose, onSaved }: Props) {
  const { notify } = useFeedback();
  const [form, setForm] = useState<TrabajoInput>(vacio);
  const [snapshot, setSnapshot] = useState("");
  const [errores, setErrores] = useState<Errores>({});
  const [errorServidor, setErrorServidor] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [tarifa, setTarifa] = useState<Tarifa | null | undefined>(undefined);

  useEffect(() => {
    if (!open) return;
    const inicial = trabajo ? desdeTrabajo(trabajo) : vacio();
    setForm(inicial);
    setSnapshot(JSON.stringify(inicial));
    setErrores({});
    setErrorServidor("");
  }, [open, trabajo]);

  // Tarifa vigente a la fecha, calculada por el servidor (misma regla que al guardar).
  useEffect(() => {
    if (!open || !form.laborId || !form.fecha) {
      setTarifa(undefined);
      return;
    }
    let vigente = true;
    obtenerTarifa(form.laborId, form.fecha)
      .then((t) => vigente && setTarifa(t))
      .catch(() => vigente && setTarifa(undefined));
    return () => {
      vigente = false;
    };
  }, [open, form.laborId, form.fecha]);

  const set = <K extends keyof TrabajoInput>(campo: K, valor: TrabajoInput[K]) => {
    setForm((prev) => ({ ...prev, [campo]: valor }));
    setErrores((prev) => ({ ...prev, [campo]: undefined }));
  };

  const nombreCliente = useMemo(() => new Map(catalogos.clientes.map((c) => [c._id, c.nombre])), [catalogos.clientes]);
  const activos = <T extends { activo: boolean; _id: string }>(lista: T[], actual?: string | string[]) => {
    const actuales = new Set(Array.isArray(actual) ? actual : actual ? [actual] : []);
    return lista.filter((item) => item.activo || actuales.has(item._id));
  };

  // Fincas agrupadas por cliente.
  const gruposFincas = useMemo(() => {
    const grupos = new Map<string, Finca[]>();
    for (const finca of activos(catalogos.fincas, form.fincaId)) {
      const cliente = (finca.clienteId && nombreCliente.get(finca.clienteId)) || "Sin cliente";
      grupos.set(cliente, [...(grupos.get(cliente) ?? []), finca]);
    }
    return [...grupos.entries()];
  }, [catalogos.fincas, nombreCliente, form.fincaId]);

  const fincaSeleccionada = catalogos.fincas.find((f) => f._id === form.fincaId);
  const clienteFinca = fincaSeleccionada?.clienteId ? nombreCliente.get(fincaSeleccionada.clienteId) : undefined;

  // Órdenes no canceladas; primero las del cliente de la finca.
  const ordenes = useMemo(() => {
    const lista = catalogos.ordenes.filter((o) => o.estado !== "Cancelada" || o._id === form.ordenId);
    const clave = clienteFinca ? claveDe(clienteFinca) : "";
    return [...lista].sort((a, b) => Number(claveDe(b.cliente) === clave) - Number(claveDe(a.cliente) === clave));
  }, [catalogos.ordenes, clienteFinca, form.ordenId]);
  const ordenSeleccionada = catalogos.ordenes.find((o) => o._id === form.ordenId);
  const ordenDeOtroCliente = ordenSeleccionada && clienteFinca && claveDe(ordenSeleccionada.cliente) !== claveDe(clienteFinca);

  const elegirMaquina = (maquinaId: string) => {
    const maquina = catalogos.maquinas.find((m) => m._id === maquinaId);
    setForm((prev) => ({
      ...prev,
      maquinaId,
      // Si todavía no hay equipo, se propone el responsable de la máquina.
      equipo: prev.equipo.length === 0 && maquina?.responsableId ? [maquina.responsableId] : prev.equipo,
    }));
  };

  const alternarPersona = (personaId: string) =>
    setForm((prev) => ({
      ...prev,
      equipo: prev.equipo.includes(personaId) ? prev.equipo.filter((p) => p !== personaId) : [...prev.equipo, personaId],
    }));

  const plantas = typeof form.cantidadPlantas === "number" ? form.cantidadPlantas : 0;
  // Vista previa; el importe definitivo lo calcula el servidor al guardar.
  const previa = tarifa
    ? {
        neto: plantas * tarifa.precioUnitario,
        total: plantas * tarifa.precioUnitario * (1 + tarifa.alicuotaIva / 100),
        porPersona: tarifa.pagoPorPlanta === null ? null : plantas * tarifa.pagoPorPlanta,
      }
    : null;

  const guardar = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorServidor("");
    const nuevos: Errores = {};
    if (!form.fecha) nuevos.fecha = "Fecha: completá este dato.";
    if (!form.fincaId) nuevos.fincaId = "Finca: elegí una opción.";
    if (!form.laborId) nuevos.laborId = "Labor: elegí una opción.";
    if (form.cantidadPlantas === "" || !Number.isInteger(form.cantidadPlantas) || form.cantidadPlantas <= 0) nuevos.cantidadPlantas = "Plantas: ingresá un número entero mayor a cero.";
    setErrores(nuevos);
    if (Object.values(nuevos).some(Boolean)) {
      focusFirstError(FORM_ID);
      return;
    }
    setGuardando(true);
    try {
      if (trabajo) await actualizarTrabajo(trabajo._id, form);
      else await crearTrabajo(form);
      notify({ type: "success", title: trabajo ? "Trabajo actualizado" : "Trabajo cargado" });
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
      title={trabajo ? "Editar trabajo" : "Nuevo trabajo"}
      description="Un parte por día, finca y labor. Los campos con * son obligatorios."
      onClose={onClose}
      footer={(requestClose) => (
        <>
          <Button variant="secondary" onClick={requestClose} disabled={guardando}>Cancelar</Button>
          <Button type="submit" form={FORM_ID} loading={guardando}>{trabajo ? "Guardar cambios" : "Cargar trabajo"}</Button>
        </>
      )}
    >
      <form id={FORM_ID} onSubmit={guardar} noValidate className={layout.formGrid}>
        {errorServidor && <div className={layout.formFull}><ErrorMessage>{errorServidor}</ErrorMessage></div>}

        <TextField label="Fecha" type="date" required value={form.fecha} error={errores.fecha} onChange={(e) => set("fecha", e.target.value)} />
        <SelectField label="Finca" required value={form.fincaId} error={errores.fincaId} hint={clienteFinca ? `Cliente: ${clienteFinca}` : undefined} onChange={(e) => set("fincaId", e.target.value)}>
          <option value="">Elegí una finca</option>
          {gruposFincas.map(([cliente, fincas]) => (
            <optgroup key={cliente} label={cliente}>
              {fincas.map((f) => <option key={f._id} value={f._id}>{f.nombre}</option>)}
            </optgroup>
          ))}
        </SelectField>

        <SelectField label="Labor" required value={form.laborId} error={errores.laborId} onChange={(e) => set("laborId", e.target.value)}>
          <option value="">Elegí una labor</option>
          {activos(catalogos.labores, form.laborId).map((l) => <option key={l._id} value={l._id}>{l.nombre}{l.categoria !== "General" ? ` (${l.categoria})` : ""}</option>)}
        </SelectField>
        <TextField
          label="Plantas"
          type="number"
          required
          min="1"
          step="1"
          inputMode="numeric"
          value={form.cantidadPlantas === "" ? "" : String(form.cantidadPlantas)}
          error={errores.cantidadPlantas}
          onChange={(e) => set("cantidadPlantas", e.target.value === "" ? "" : Number(e.target.value))}
        />

        {form.laborId && tarifa === null && (
          <div className={`${layout.formFull} ${styles.aviso}`} role="alert">
            <AlertTriangle size={16} aria-hidden="true" /> Esta labor no tiene precio vigente para esa fecha. Revisá la fecha o el historial de precios en Configuración.
          </div>
        )}
        {tarifa && previa && (
          <div className={`${layout.formFull} ${styles.previa}`} aria-live="polite">
            <div><span>Precio por planta</span><strong>{formatMoney(tarifa.precioUnitario, 2)} + IVA {formatNumber(tarifa.alicuotaIva, 1)}%</strong></div>
            <div><span>A facturar</span><strong>{formatMoney(previa.neto, 2)} <small>({formatMoney(previa.total, 2)} con IVA)</small></strong></div>
            <div>
              <span>Pago por persona</span>
              <strong>{previa.porPersona === null ? "Sin tarifa definida" : `${formatMoney(previa.porPersona, 2)} × ${form.equipo.length || 0}`}</strong>
            </div>
          </div>
        )}

        <SelectField label="Máquina" value={form.maquinaId} onChange={(e) => elegirMaquina(e.target.value)}>
          <option value="">Sin especificar</option>
          {activos(catalogos.maquinas, form.maquinaId).map((m) => <option key={m._id} value={m._id}>{m.nombre}</option>)}
        </SelectField>
        <SelectField
          label="Orden de compra"
          value={form.ordenId}
          hint={ordenDeOtroCliente ? "Atención: la orden es de otro cliente." : "Si todavía no llegó, dejala vacía y asignala después."}
          onChange={(e) => set("ordenId", e.target.value)}
        >
          <option value="">Sin orden todavía</option>
          {ordenes.map((o) => <option key={o._id} value={o._id}>{o.numero} · {o.cliente}</option>)}
        </SelectField>

        <fieldset className={`${layout.formFull} ${styles.equipo}`}>
          <legend>Equipo <small>(cada integrante cobra plantas × pago por planta)</small></legend>
          {activos(catalogos.personas, form.equipo).length === 0 ? (
            <p className={styles.muted}>Cargá el personal en Configuración.</p>
          ) : (
            <div className={styles.equipoLista}>
              {activos(catalogos.personas, form.equipo).map((p) => (
                <label key={p._id} className={styles.check}>
                  <input type="checkbox" checked={form.equipo.includes(p._id)} onChange={() => alternarPersona(p._id)} />
                  <span>{p.nombre}</span>
                </label>
              ))}
            </div>
          )}
        </fieldset>

        <div className={layout.formFull}>
          <TextAreaField label="Observaciones" rows={2} value={form.observaciones} onChange={(e) => set("observaciones", e.target.value)} />
        </div>
      </form>
    </Modal>
  );
}
