import { useEffect, useState } from "react";
import type { NewTransaction } from "../../types/Transaction";
import { AYUDA_ENLACE_CORREO, Button, ErrorMessage, Modal, SelectField, TextAreaField, TextField, layout } from "../ui";
import { todayInputValue } from "../../utils/format";
import { getErrorMessage } from "../../utils/errors";
import { focusFirstError } from "../../utils/forms";
import styles from "./ModalNuevaTransaccion.module.css";

interface Props {
  open: boolean;
  /** Movimiento a editar. Si no se indica, se crea uno nuevo. */
  transaction?: (NewTransaction & { id?: string }) | null;
  defaultType?: NewTransaction["type"];
  /** Proveedores ya usados, para escribirlos siempre igual. */
  proveedores?: string[];
  onClose: () => void;
  /** Debe lanzar un error si no se pudo guardar: el formulario queda abierto. */
  onSave: (transaction: NewTransaction) => Promise<void>;
}

type Errores = Partial<Record<"title" | "category" | "amount" | "date", string>>;

// Sugerencias para escribir siempre igual las categorías (se puede usar cualquier otra).
const CATEGORIAS = {
  expense: ["Mantenimiento", "Repuestos", "Sueldos y jornales", "Impuestos", "Servicios", "Seguros", "Fletes", "Otros gastos"],
  income: ["Servicios de poda", "Venta de equipos", "Reintegros", "Otros ingresos"],
};

const vacio = (type: NewTransaction["type"]): NewTransaction => ({
  title: "",
  amount: 0,
  type,
  category: "",
  description: "",
  date: todayInputValue(),
  hasIVA: false,
  proveedor: "",
  comprobante: "",
  enlaceCorreo: "",
});

export default function ModalNuevaTransaccion({ open, transaction, defaultType = "expense", proveedores = [], onClose, onSave }: Props) {
  const [form, setForm] = useState<NewTransaction>(vacio(defaultType));
  const [errores, setErrores] = useState<Errores>({});
  const [errorServidor, setErrorServidor] = useState("");
  const [loading, setLoading] = useState(false);
  const [snapshot, setSnapshot] = useState("");

  useEffect(() => {
    if (!open) return;
    const base = transaction ? { ...vacio(transaction.type), ...transaction, date: transaction.date.slice(0, 10) } : vacio(defaultType);
    setForm(base);
    setSnapshot(JSON.stringify(base));
    setErrores({});
    setErrorServidor("");
  }, [open, transaction, defaultType]);

  const set = <K extends keyof NewTransaction>(campo: K, valor: NewTransaction[K]) => {
    setForm((prev) => ({ ...prev, [campo]: valor }));
    setErrores((prev) => ({ ...prev, [campo]: undefined }));
  };

  const validar = () => {
    const nuevos: Errores = {};
    if (!form.title.trim()) nuevos.title = "Ingresá un concepto.";
    if (!form.category.trim()) nuevos.category = "Ingresá una categoría.";
    if (!(form.amount > 0)) nuevos.amount = "El importe debe ser mayor a cero.";
    if (!form.date) nuevos.date = "Ingresá la fecha.";
    setErrores(nuevos);
    return Object.keys(nuevos).length === 0;
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorServidor("");
    if (!validar()) {
      focusFirstError("form-movimiento");
      return;
    }
    setLoading(true);
    try {
      await onSave({ ...form, title: form.title.trim(), category: form.category.trim() });
      onClose();
    } catch (error) {
      setErrorServidor(getErrorMessage(error, "No se pudo guardar el movimiento."));
    } finally {
      setLoading(false);
    }
  };

  const listId = `categorias-${form.type}`;

  return (
    <Modal
      open={open}
      locked={loading}
      dirty={snapshot !== "" && JSON.stringify(form) !== snapshot}
      title={transaction ? "Editar movimiento" : "Registrar movimiento"}
      description="Para ingresos o gastos que no provienen de una orden, un cobro o una carga de combustible."
      onClose={onClose}
      footer={(requestClose) => (
        <>
          <Button variant="secondary" onClick={requestClose} disabled={loading}>Cancelar</Button>
          <Button type="submit" form="form-movimiento" loading={loading}>{transaction ? "Guardar cambios" : "Registrar"}</Button>
        </>
      )}
    >
      <form id="form-movimiento" onSubmit={handleSubmit} noValidate className={layout.formGrid}>
        {errorServidor && <div className={layout.formFull}><ErrorMessage>{errorServidor}</ErrorMessage></div>}
        <div className={layout.formFull}>
          <fieldset className={styles.typeSwitch}>
            <legend className="visually-hidden">Tipo de movimiento</legend>
            {(["expense", "income"] as const).map((type) => (
              <label key={type} className={form.type === type ? styles.typeActive : undefined}>
                <input type="radio" name="type" value={type} checked={form.type === type} onChange={() => set("type", type)} />
                {type === "expense" ? "Gasto" : "Ingreso"}
              </label>
            ))}
          </fieldset>
        </div>
        <div className={layout.formFull}>
          <TextField label="Concepto" required value={form.title} onChange={(e) => set("title", e.target.value)} placeholder={form.type === "expense" ? "Ej. Cambio de cuchillas" : "Ej. Reintegro de seguro"} error={errores.title} />
        </div>
        <TextField label="Importe" required type="number" min="0" step="0.01" inputMode="decimal" value={form.amount || ""} onChange={(e) => set("amount", Number(e.target.value))} error={errores.amount} />
        <TextField label="Fecha" required type="date" value={form.date} onChange={(e) => set("date", e.target.value)} error={errores.date} />
        <TextField label="Categoría" required list={listId} value={form.category} onChange={(e) => set("category", e.target.value)} placeholder="Elegí o escribí una" error={errores.category} />
        <datalist id={listId}>{CATEGORIAS[form.type].map((cat) => <option key={cat} value={cat} />)}</datalist>
        <SelectField label="IVA" value={form.hasIVA ? "si" : "no"} onChange={(e) => set("hasIVA", e.target.value === "si")}>
          <option value="no">Sin IVA discriminado</option>
          <option value="si">Incluye IVA</option>
        </SelectField>
        {form.type === "expense" && (
          <>
            <TextField label="Proveedor" list={`${listId}-proveedores`} value={form.proveedor ?? ""} onChange={(e) => set("proveedor", e.target.value)} placeholder="Dónde se compró (ej. Autino)" hint="Opcional. Te sugiere los que ya cargaste." />
            <datalist id={`${listId}-proveedores`}>{proveedores.map((p) => <option key={p} value={p} />)}</datalist>
            <TextField label="N.º de factura" value={form.comprobante ?? ""} onChange={(e) => set("comprobante", e.target.value)} placeholder="Ej. A-0003-00012345" hint="Opcional. El de la factura del proveedor." />
          </>
        )}
        <div className={layout.formFull}>
          <TextField label="Link al correo con el comprobante" type="url" inputMode="url" value={form.enlaceCorreo ?? ""} onChange={(e) => set("enlaceCorreo", e.target.value)} placeholder="https://mail.google.com/…" hint={AYUDA_ENLACE_CORREO} />
        </div>
        <div className={layout.formFull}>
          <TextAreaField label="Descripción" rows={3} value={form.description} onChange={(e) => set("description", e.target.value)} placeholder="Opcional: detalle de lo que se compró…" />
        </div>
      </form>
    </Modal>
  );
}
