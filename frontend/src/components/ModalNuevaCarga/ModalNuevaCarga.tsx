import { useEffect, useState } from "react";
import type { Combustible } from "../../types/Combustible";
import type { Maquina } from "../../types/Configuracion";
import { listarCatalogo } from "../../services/ConfiguracionService";
import { Button, ErrorMessage, Modal, SelectField, TextAreaField, TextField, layout } from "../ui";
import { formatMoney, todayInputValue } from "../../utils/format";
import { getErrorMessage } from "../../utils/errors";
import { focusFirstError } from "../../utils/forms";

interface Props {
  open: boolean;
  onClose: () => void;
  carga?: Combustible | null;
  /** Debe lanzar un error si no se pudo guardar: el formulario queda abierto. */
  onGuardar: (data: Combustible) => Promise<void>;
}

type Errores = Partial<Record<"fecha" | "equipo" | "operador" | "litros" | "precioLitro", string>>;

const formularioInicial = (): Combustible => ({
  fecha: todayInputValue(),
  tipo: "camioneta",
  equipo: "",
  operador: "",
  litros: 0,
  precioLitro: 0,
  total: 0,
  observaciones: "",
  maquinaId: "",
});

const formatearFechaParaInput = (fecha: string) => {
  const fechaParseada = new Date(fecha);
  return Number.isNaN(fechaParseada.getTime()) ? "" : fechaParseada.toISOString().slice(0, 10);
};

export default function ModalNuevaCarga({ open, onClose, carga, onGuardar }: Props) {
  const [formData, setFormData] = useState<Combustible>(formularioInicial);
  const [errores, setErrores] = useState<Errores>({});
  const [errorServidor, setErrorServidor] = useState("");
  const [loading, setLoading] = useState(false);
  const [snapshot, setSnapshot] = useState("");
  const [maquinas, setMaquinas] = useState<Maquina[]>([]);

  useEffect(() => {
    if (!open) return;
    listarCatalogo<Maquina>("maquinas").then(setMaquinas).catch(() => setMaquinas([]));
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const base = carga ? { ...carga, fecha: formatearFechaParaInput(carga.fecha), maquinaId: carga.maquinaId ?? "" } : formularioInicial();
    setFormData(base);
    setSnapshot(JSON.stringify(base));
    setErrores({});
    setErrorServidor("");
  }, [carga, open]);

  const total = Math.round(Number(formData.litros) * Number(formData.precioLitro) * 100) / 100;

  const set = <K extends keyof Combustible>(campo: K, valor: Combustible[K]) => {
    setFormData((prev) => ({ ...prev, [campo]: valor }));
    setErrores((prev) => ({ ...prev, [campo]: undefined }));
  };

  // Al elegir una máquina se completa el equipo con su nombre (si estaba vacío).
  const elegirMaquina = (id: string) => {
    const m = maquinas.find((x) => x._id === id);
    setFormData((prev) => ({
      ...prev,
      maquinaId: id,
      tipo: m ? "maquina" : prev.tipo,
      equipo: m && !prev.equipo.trim() ? `${m.nombre}${m.patente && !m.nombre.includes(m.patente) ? ` (${m.patente})` : ""}` : prev.equipo,
    }));
    setErrores((prev) => ({ ...prev, equipo: undefined }));
  };

  const validar = () => {
    const nuevos: Errores = {};
    if (!formData.fecha) nuevos.fecha = "Ingresá la fecha de la carga.";
    if (!formData.equipo.trim()) nuevos.equipo = "Ingresá el equipo.";
    if (!formData.operador.trim()) nuevos.operador = "Ingresá el operador.";
    if (!(formData.litros > 0)) nuevos.litros = "Los litros deben ser mayores a cero.";
    if (!(formData.precioLitro > 0)) nuevos.precioLitro = "Ingresá un precio por litro válido.";
    setErrores(nuevos);
    return Object.keys(nuevos).length === 0;
  };

  const guardar = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorServidor("");
    if (!validar()) {
      focusFirstError("form-carga");
      return;
    }
    setLoading(true);
    try {
      await onGuardar({ ...formData, total });
      onClose();
    } catch (error) {
      setErrorServidor(getErrorMessage(error, "No se pudo guardar la carga."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      locked={loading}
      dirty={snapshot !== "" && JSON.stringify(formData) !== snapshot}
      title={carga ? "Editar carga de combustible" : "Nueva carga de combustible"}
      description="El total se calcula automáticamente y se registra como gasto en Finanzas."
      onClose={onClose}
      footer={(requestClose) => (
        <>
          <Button variant="secondary" onClick={requestClose} disabled={loading}>Cancelar</Button>
          <Button type="submit" form="form-carga" loading={loading}>{carga ? "Guardar cambios" : "Registrar carga"}</Button>
        </>
      )}
    >
      <form id="form-carga" onSubmit={guardar} noValidate className={layout.formGrid}>
        {errorServidor && <div className={layout.formFull}><ErrorMessage>{errorServidor}</ErrorMessage></div>}
        <TextField label="Fecha" required type="date" value={formData.fecha} onChange={(e) => set("fecha", e.target.value)} error={errores.fecha} />
        <SelectField label="Máquina" value={formData.maquinaId ?? ""} hint="Elegila si es una de las podadoras: suma a su rentabilidad." onChange={(e) => elegirMaquina(e.target.value)}>
          <option value="">Otro equipo (camioneta, tractor…)</option>
          {maquinas.filter((m) => m.activo || m._id === formData.maquinaId).map((m) => <option key={m._id} value={m._id}>{m.nombre}{m.patente && !m.nombre.includes(m.patente) ? ` (${m.patente})` : ""}</option>)}
        </SelectField>
        <SelectField label="Tipo de equipo" value={formData.tipo} onChange={(e) => set("tipo", e.target.value as Combustible["tipo"])}>
          <option value="camioneta">Camioneta</option>
          <option value="tractor">Tractor</option>
          <option value="maquina">Máquina</option>
        </SelectField>
        <TextField label="Equipo" required value={formData.equipo} onChange={(e) => set("equipo", e.target.value)} placeholder="Ej. Máquina de techo" error={errores.equipo} />
        <TextField label="Operador" required value={formData.operador} onChange={(e) => set("operador", e.target.value)} placeholder="Nombre de quien cargó" error={errores.operador} />
        <TextField label="Litros" required type="number" min="0" step="0.01" inputMode="decimal" value={formData.litros || ""} onChange={(e) => set("litros", Number(e.target.value))} error={errores.litros} />
        <TextField label="Precio por litro" required type="number" min="0" step="0.01" inputMode="decimal" value={formData.precioLitro || ""} onChange={(e) => set("precioLitro", Number(e.target.value))} error={errores.precioLitro} />
        <div className={`${layout.formFull} ${layout.statLine}`}><span>Total de la carga <strong>{formatMoney(total, 2)}</strong></span></div>
        <div className={layout.formFull}>
          <TextAreaField label="Observaciones" rows={3} value={formData.observaciones ?? ""} onChange={(e) => set("observaciones", e.target.value)} placeholder="Opcional" />
        </div>
      </form>
    </Modal>
  );
}
