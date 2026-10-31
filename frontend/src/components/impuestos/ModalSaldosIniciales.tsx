import { useEffect, useState } from "react";
import { Button, ErrorMessage, Modal, TextAreaField, TextField, layout, useFeedback } from "../ui";
import type { ConfiguracionImpuestos } from "../../types/Impuestos";
import { guardarConfiguracionImpuestos } from "../../services/ImpuestoService";
import { getErrorMessage } from "../../utils/errors";

interface Props {
  open: boolean;
  configuracion: ConfiguracionImpuestos | null;
  onClose: () => void;
  onSaved: () => void;
}

const FORM_ID = "form-saldos-iva";
type Monto = number | "";

export default function ModalSaldosIniciales({ open, configuracion, onClose, onSaved }: Props) {
  const { notify } = useFeedback();
  const [form, setForm] = useState({ ivaPeriodoInicio: "", ivaSaldoTecnicoInicial: "" as Monto, ivaSaldoLibreInicial: "" as Monto, iibbAlicuota: "" as Monto, observaciones: "" });
  const [snapshot, setSnapshot] = useState("");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!open) return;
    const c = configuracion;
    const inicial = {
      ivaPeriodoInicio: c?.ivaPeriodoInicio ?? "",
      ivaSaldoTecnicoInicial: (c?.ivaSaldoTecnicoInicial || "") as Monto,
      ivaSaldoLibreInicial: (c?.ivaSaldoLibreInicial || "") as Monto,
      iibbAlicuota: (c?.iibbAlicuota ?? "") as Monto,
      observaciones: c?.observaciones ?? "",
    };
    setForm(inicial);
    setSnapshot(JSON.stringify(inicial));
    setError("");
  }, [open, configuracion]);

  const monto = (v: string): Monto => (v === "" ? "" : Number(v));
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((p) => ({ ...p, [k]: v }));

  const guardar = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if ((form.ivaSaldoTecnicoInicial !== "" || form.ivaSaldoLibreInicial !== "") && !form.ivaPeriodoInicio) {
      setError("Indicá desde qué período rigen los saldos iniciales.");
      return;
    }
    setGuardando(true);
    try {
      await guardarConfiguracionImpuestos(form);
      notify({ type: "success", title: "Datos de impuestos guardados" });
      onSaved();
    } catch (e) {
      setError(getErrorMessage(e, "No se pudieron guardar los datos."));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal
      open={open}
      locked={guardando}
      dirty={snapshot !== "" && JSON.stringify(form) !== snapshot}
      title="Saldos iniciales y alícuotas"
      description="Datos que da el contador según la última declaración jurada presentada. Si no los cargás, el cálculo arranca en 0."
      onClose={onClose}
      footer={(requestClose) => (
        <>
          <Button variant="secondary" onClick={requestClose} disabled={guardando}>Cancelar</Button>
          <Button type="submit" form={FORM_ID} loading={guardando}>Guardar</Button>
        </>
      )}
    >
      <form id={FORM_ID} onSubmit={guardar} noValidate className={layout.formGrid}>
        {error && <div className={layout.formFull}><ErrorMessage>{error}</ErrorMessage></div>}
        <div className={layout.formFull}>
          <TextField label="IVA: primer período del cálculo" type="month" value={form.ivaPeriodoInicio} hint="El mes siguiente a la última DDJJ presentada (por ejemplo 2025-01)." onChange={(e) => set("ivaPeriodoInicio", e.target.value)} />
        </div>
        <TextField label="Saldo técnico a favor al inicio" type="number" min="0" step="0.01" inputMode="decimal" value={String(form.ivaSaldoTecnicoInicial)} hint="Crédito fiscal que sobró (F.2002)." onChange={(e) => set("ivaSaldoTecnicoInicial", monto(e.target.value))} />
        <TextField label="Saldo de libre disponibilidad al inicio" type="number" min="0" step="0.01" inputMode="decimal" value={String(form.ivaSaldoLibreInicial)} hint="Retenciones y percepciones que sobraron." onChange={(e) => set("ivaSaldoLibreInicial", monto(e.target.value))} />
        <div className={layout.formFull}>
          <TextField label="Alícuota de Ingresos Brutos Tucumán (%)" type="number" min="0" max="100" step="0.01" inputMode="decimal" value={String(form.iibbAlicuota)} hint="Dejala vacía si no la sabés: no se calcula el impuesto, solo la base." onChange={(e) => set("iibbAlicuota", monto(e.target.value))} />
        </div>
        <div className={layout.formFull}>
          <TextAreaField label="Observaciones" rows={2} value={form.observaciones} onChange={(e) => set("observaciones", e.target.value)} />
        </div>
      </form>
    </Modal>
  );
}
