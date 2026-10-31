import { useEffect, useMemo, useState } from "react";
import { AYUDA_ENLACE_CORREO, Button, ErrorMessage, Modal, SelectField, TextField, layout, useFeedback } from "../ui";
import type { Maquina } from "../../types/Configuracion";
import { DESTINOS_COMPRA, type DestinoCompra, type Proveedor } from "../../types/Compra";
import { crearCompra } from "../../services/CompraService";
import { getErrorMessage } from "../../utils/errors";
import { focusFirstError } from "../../utils/forms";
import { formatMoney, todayInputValue } from "../../utils/format";
import styles from "./Compras.module.css";

interface Props {
  open: boolean;
  maquinas: Maquina[];
  proveedores: Proveedor[];
  onClose: () => void;
  onSaved: () => void;
}

const FORM_ID = "form-ticket";
type Errores = Partial<Record<"fecha" | "comercio" | "total" | "maquinaId", string>>;

const vacio = () => ({
  fecha: todayInputValue(), comercio: "", cuit: "", tipo: "83", numero: "", total: "" as number | "",
  destino: "Gasto general" as DestinoCompra, maquinaId: "", descripcion: "", enlaceCorreo: "",
});

// Carga rápida de tickets y comprobantes que no aparecen en ARCA (sin IVA discriminado).
export default function ModalTicket({ open, maquinas, proveedores, onClose, onSaved }: Props) {
  const { notify } = useFeedback();
  const [form, setForm] = useState(vacio);
  const [snapshot, setSnapshot] = useState("");
  const [errores, setErrores] = useState<Errores>({});
  const [errorServidor, setErrorServidor] = useState("");
  const [repetido, setRepetido] = useState(false);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!open) return;
    const inicial = vacio();
    setForm(inicial);
    setSnapshot(JSON.stringify(inicial));
    setErrores({});
    setErrorServidor("");
    setRepetido(false);
  }, [open]);

  const set = <K extends keyof ReturnType<typeof vacio>>(k: K, v: ReturnType<typeof vacio>[K]) => {
    setForm((p) => ({ ...p, [k]: v }));
    setErrores((p) => ({ ...p, [k]: undefined }));
    setRepetido(false);
  };

  const porNombre = useMemo(() => new Map(proveedores.map((p) => [p.razonSocial.toLowerCase(), p])), [proveedores]);
  const elegirComercio = (nombre: string) => {
    set("comercio", nombre);
    const p = porNombre.get(nombre.trim().toLowerCase());
    if (p?.cuit && !form.cuit) set("cuit", p.cuit);
  };

  const guardar = async (event: React.FormEvent, permitirRepetido = false) => {
    event.preventDefault();
    setErrorServidor("");
    const nuevos: Errores = {};
    if (!form.fecha) nuevos.fecha = "Fecha: completá este dato.";
    if (!form.comercio.trim()) nuevos.comercio = "Comercio: completá dónde se compró.";
    if (form.total === "" || Number(form.total) <= 0) nuevos.total = "Total: ingresá lo que se pagó.";
    if (form.destino === "Mantenimiento de máquina" && !form.maquinaId) nuevos.maquinaId = "Máquina: elegí a cuál corresponde.";
    setErrores(nuevos);
    if (Object.values(nuevos).some(Boolean)) {
      focusFirstError(FORM_ID);
      return;
    }
    setGuardando(true);
    try {
      await crearCompra({
        fecha: form.fecha,
        tipoCodigo: Number(form.tipo),
        proveedorNombre: form.comercio.trim(),
        proveedorCuit: form.cuit.trim(),
        ...(form.numero.trim() ? { puntoVenta: 0, numero: form.numero.replace(/\D/g, "") || form.numero } : { sinNumero: true }),
        alicuotas: {},
        total: form.total,
        destino: form.destino,
        maquinaId: form.maquinaId,
        descripcion: form.descripcion,
        enlaceCorreo: form.enlaceCorreo,
        permitirRepetido,
      });
      notify({ type: "success", title: "Ticket cargado", message: `${form.comercio.trim()} · ${formatMoney(Number(form.total), 2)}` });
      onSaved();
    } catch (e) {
      const codigo = (e as { response?: { data?: { codigo?: string } } })?.response?.data?.codigo;
      if (codigo === "TICKET_REPETIDO") setRepetido(true);
      setErrorServidor(getErrorMessage(e, "No se pudo guardar el ticket."));
    } finally {
      setGuardando(false);
    }
  };

  const maquinasVisibles = maquinas.filter((m) => m.activo || m._id === form.maquinaId);

  return (
    <Modal
      open={open}
      locked={guardando}
      dirty={snapshot !== "" && JSON.stringify(form) !== snapshot}
      title="Cargar ticket"
      description="Para tickets y comprobantes que no aparecen en ARCA. Cuentan como gasto en Ganancias; no dan crédito de IVA."
      onClose={onClose}
      footer={(requestClose) => (
        <>
          <Button variant="secondary" onClick={requestClose} disabled={guardando}>Cancelar</Button>
          {repetido
            ? <Button form={FORM_ID} loading={guardando} onClick={(e) => void guardar(e as unknown as React.FormEvent, true)}>Es otro ticket, guardar igual</Button>
            : <Button type="submit" form={FORM_ID} loading={guardando}>Guardar ticket</Button>}
        </>
      )}
    >
      <form id={FORM_ID} onSubmit={(e) => void guardar(e)} noValidate className={layout.formGrid}>
        <p className={`${layout.formFull} ${styles.nota}`}>Si es una factura A o un ticket electrónico con CAE, no lo cargues acá: entra solo al importar de ARCA y quedaría repetido.</p>
        {errorServidor && <div className={layout.formFull}><ErrorMessage>{errorServidor}</ErrorMessage></div>}
        <TextField label="Fecha" type="date" required value={form.fecha} error={errores.fecha} onChange={(e) => set("fecha", e.target.value)} />
        <TextField label="Total pagado" type="number" min="0" step="0.01" inputMode="decimal" required value={String(form.total)} error={errores.total} onChange={(e) => set("total", e.target.value === "" ? "" : Number(e.target.value))} />
        <TextField label="Comercio" required list="comercios-ticket" value={form.comercio} error={errores.comercio} placeholder="Ej.: Ferretería El Tornillo" onChange={(e) => elegirComercio(e.target.value)} />
        <datalist id="comercios-ticket">{proveedores.map((p) => <option key={p._id} value={p.razonSocial} />)}</datalist>
        <TextField label="CUIT del comercio" inputMode="numeric" value={form.cuit} placeholder="Opcional" onChange={(e) => set("cuit", e.target.value)} />
        <SelectField label="Tipo" value={form.tipo} onChange={(e) => set("tipo", e.target.value)}>
          <option value="83">Ticket</option>
          <option value="0">Otro comprobante (recibo, sin CUIT…)</option>
        </SelectField>
        <TextField label="Número del ticket" value={form.numero} placeholder="Opcional" hint="Si no tiene, dejalo vacío." onChange={(e) => set("numero", e.target.value)} />
        <SelectField label="Destino" value={form.destino} onChange={(e) => set("destino", e.target.value as DestinoCompra)}>
          {DESTINOS_COMPRA.filter((d) => d !== "Bien de uso").map((d) => <option key={d} value={d}>{d}</option>)}
        </SelectField>
        {form.destino === "Mantenimiento de máquina" || form.destino === "Combustible" ? (
          <SelectField label="Máquina" required={form.destino === "Mantenimiento de máquina"} value={form.maquinaId} error={errores.maquinaId} onChange={(e) => set("maquinaId", e.target.value)}>
            <option value="">{form.destino === "Combustible" ? "Sin máquina en particular" : "Elegí la máquina"}</option>
            {maquinasVisibles.map((m) => <option key={m._id} value={m._id}>{m.nombre}{m.patente && !m.nombre.includes(m.patente) ? ` (${m.patente})` : ""}</option>)}
          </SelectField>
        ) : <span />}
        <div className={layout.formFull}>
          <TextField label="Qué se compró" value={form.descripcion} placeholder="Ej.: bulones y electrodos" onChange={(e) => set("descripcion", e.target.value)} />
        </div>
        <div className={layout.formFull}>
          <TextField label="Link a la foto del ticket" type="url" inputMode="url" placeholder="https://mail.google.com/…" value={form.enlaceCorreo} hint={AYUDA_ENLACE_CORREO} onChange={(e) => set("enlaceCorreo", e.target.value)} />
        </div>
      </form>
    </Modal>
  );
}
