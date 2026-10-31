import { useEffect, useState } from "react";
import { Button, ErrorMessage, Modal, SelectField, TextAreaField, TextField, layout, useFeedback } from "../ui";
import type { Maquina } from "../../types/Configuracion";
import type { BienAmortizable, BienInput, SugerenciaBien } from "../../types/Impuestos";
import { actualizarBien, crearBien } from "../../services/ImpuestoService";
import { getErrorMessage } from "../../utils/errors";
import { focusFirstError } from "../../utils/forms";

interface Props {
  open: boolean;
  bien: BienAmortizable | null;
  sugerencia: SugerenciaBien | null;
  maquinas: Maquina[];
  onClose: () => void;
  onSaved: () => void;
}

const FORM_ID = "form-bien-uso";
type Errores = Partial<Record<"descripcion" | "fechaAlta" | "valorOrigen" | "vidaUtilAnios", string>>;

const vacio = (): BienInput => ({ descripcion: "", maquinaId: "", compraId: "", fechaAlta: "", fechaBaja: "", valorOrigen: "", vidaUtilAnios: "", observaciones: "" });

export default function ModalBienUso({ open, bien, sugerencia, maquinas, onClose, onSaved }: Props) {
  const { notify } = useFeedback();
  const [form, setForm] = useState<BienInput>(vacio);
  const [snapshot, setSnapshot] = useState("");
  const [errores, setErrores] = useState<Errores>({});
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!open) return;
    const inicial: BienInput = bien
      ? { descripcion: bien.descripcion, maquinaId: bien.maquinaId ?? "", compraId: bien.compraId ?? "", fechaAlta: bien.fechaAlta.slice(0, 10), fechaBaja: bien.fechaBaja?.slice(0, 10) ?? "", valorOrigen: bien.valorOrigen, vidaUtilAnios: bien.vidaUtilAnios, observaciones: bien.observaciones ?? "" }
      : sugerencia
        ? { ...vacio(), descripcion: sugerencia.descripcion || `Compra a ${sugerencia.proveedor}`, maquinaId: sugerencia.maquinaId ?? "", compraId: sugerencia.compraId, fechaAlta: sugerencia.fecha.slice(0, 10), valorOrigen: sugerencia.valorSugerido }
        : vacio();
    setForm(inicial);
    setSnapshot(JSON.stringify(inicial));
    setErrores({});
    setError("");
  }, [open, bien, sugerencia]);

  const set = <K extends keyof BienInput>(k: K, v: BienInput[K]) => {
    setForm((p) => ({ ...p, [k]: v }));
    setErrores((p) => ({ ...p, [k]: undefined }));
  };

  const guardar = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    const nuevos: Errores = {};
    if (!form.descripcion.trim()) nuevos.descripcion = "Descripción: completá este dato.";
    if (!form.fechaAlta) nuevos.fechaAlta = "Fecha de alta: completá este dato.";
    if (form.valorOrigen === "" || Number(form.valorOrigen) <= 0) nuevos.valorOrigen = "Valor de origen: ingresá el importe sin IVA.";
    if (form.vidaUtilAnios === "" || !Number.isInteger(Number(form.vidaUtilAnios)) || Number(form.vidaUtilAnios) < 1) nuevos.vidaUtilAnios = "Vida útil: ingresá los años.";
    setErrores(nuevos);
    if (Object.values(nuevos).some(Boolean)) {
      focusFirstError(FORM_ID);
      return;
    }
    setGuardando(true);
    try {
      if (bien) await actualizarBien(bien._id, form);
      else await crearBien(form);
      notify({ type: "success", title: bien ? "Bien de uso actualizado" : "Bien de uso agregado" });
      onSaved();
    } catch (e) {
      setError(getErrorMessage(e, "No se pudo guardar el bien de uso."));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal
      open={open}
      locked={guardando}
      dirty={snapshot !== "" && JSON.stringify(form) !== snapshot}
      title={bien ? "Editar bien de uso" : "Agregar bien de uso"}
      description="Máquinas, equipos o vehículos que se amortizan en Ganancias: se descuenta una parte por año en lugar de todo en el año de compra."
      onClose={onClose}
      footer={(requestClose) => (
        <>
          <Button variant="secondary" onClick={requestClose} disabled={guardando}>Cancelar</Button>
          <Button type="submit" form={FORM_ID} loading={guardando}>{bien ? "Guardar cambios" : "Agregar"}</Button>
        </>
      )}
    >
      <form id={FORM_ID} onSubmit={guardar} noValidate className={layout.formGrid}>
        {error && <div className={layout.formFull}><ErrorMessage>{error}</ErrorMessage></div>}
        <div className={layout.formFull}>
          <TextField label="Descripción" required value={form.descripcion} error={errores.descripcion} placeholder="Ej.: Podadora techera PHT006" onChange={(e) => set("descripcion", e.target.value)} />
        </div>
        <SelectField label="Máquina" value={form.maquinaId} hint="Opcional." onChange={(e) => set("maquinaId", e.target.value)}>
          <option value="">Ninguna</option>
          {maquinas.map((m) => <option key={m._id} value={m._id}>{m.nombre}</option>)}
        </SelectField>
        <TextField label="Fecha de alta (compra)" type="date" required value={form.fechaAlta} error={errores.fechaAlta} onChange={(e) => set("fechaAlta", e.target.value)} />
        <TextField label="Valor de origen (sin IVA)" type="number" min="0" step="0.01" inputMode="decimal" required value={String(form.valorOrigen)} error={errores.valorOrigen} onChange={(e) => set("valorOrigen", e.target.value === "" ? "" : Number(e.target.value))} />
        <TextField label="Vida útil (años)" type="number" min="1" max="50" step="1" inputMode="numeric" required value={String(form.vidaUtilAnios)} error={errores.vidaUtilAnios} hint="La define el contador (por ejemplo 5 o 10 años)." onChange={(e) => set("vidaUtilAnios", e.target.value === "" ? "" : Number(e.target.value))} />
        <TextField label="Fecha de baja (venta o desguace)" type="date" value={form.fechaBaja} hint="Opcional. El año de baja no se amortiza." onChange={(e) => set("fechaBaja", e.target.value)} />
        <div className={layout.formFull}>
          <TextAreaField label="Observaciones" rows={2} value={form.observaciones} onChange={(e) => set("observaciones", e.target.value)} />
        </div>
      </form>
    </Modal>
  );
}
