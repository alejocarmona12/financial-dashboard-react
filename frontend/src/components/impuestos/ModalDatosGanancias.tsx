import { useEffect, useState } from "react";
import { Copy, Plus, Trash2 } from "lucide-react";
import { Button, ErrorMessage, Modal, TextAreaField, TextField, useFeedback } from "../ui";
import type { DatosGanancias } from "../../types/Impuestos";
import { guardarDatosGanancias, obtenerDatosGanancias } from "../../services/ImpuestoService";
import { getErrorMessage } from "../../utils/errors";
import styles from "./Impuestos.module.css";

interface Props {
  open: boolean;
  anio: number;
  datos: DatosGanancias | null;
  onClose: () => void;
  onSaved: () => void;
}

type Monto = number | "";
interface FilaConcepto { concepto: string; importe: Monto }
interface FilaTramo { desde: Monto; hasta: Monto; fijo: Monto; porcentaje: Monto }
interface Form {
  escala: FilaTramo[];
  gananciaNoImponible: Monto;
  deduccionEspecial: Monto;
  cargasFamilia: FilaConcepto[];
  deduccionesGenerales: FilaConcepto[];
  otrosGastos: FilaConcepto[];
  anticipos: FilaConcepto[];
  otrosPagosACuenta: FilaConcepto[];
  porcentajeImpuestoCheque: Monto;
  observaciones: string;
}
type Lista = "cargasFamilia" | "deduccionesGenerales" | "otrosGastos" | "anticipos" | "otrosPagosACuenta";

const FORM_ID = "form-datos-ganancias";
const monto = (v: string): Monto => (v === "" ? "" : Number(v));
const aForm = (d: DatosGanancias | null): Form => ({
  escala: (d?.escala ?? []).map((t) => ({ desde: t.desde, hasta: t.hasta ?? "", fijo: t.fijo, porcentaje: t.porcentaje })),
  gananciaNoImponible: d?.gananciaNoImponible || "",
  deduccionEspecial: d?.deduccionEspecial || "",
  cargasFamilia: d?.cargasFamilia ?? [],
  deduccionesGenerales: d?.deduccionesGenerales ?? [],
  otrosGastos: d?.otrosGastos ?? [],
  anticipos: d?.anticipos ?? [],
  otrosPagosACuenta: d?.otrosPagosACuenta ?? [],
  porcentajeImpuestoCheque: d?.porcentajeImpuestoCheque ?? 33,
  observaciones: d?.observaciones ?? "",
});

const LISTAS: Array<{ campo: Lista; titulo: string; ayuda: string; ejemplo: string }> = [
  { campo: "cargasFamilia", titulo: "Cargas de familia", ayuda: "Cónyuge, hijos: el importe anual deducible de cada uno.", ejemplo: "Hijo menor de 18" },
  { campo: "deduccionesGenerales", titulo: "Deducciones generales", ayuda: "Aportes de autónomos, obra social, prepaga, seguros, donaciones… ya con los topes aplicados.", ejemplo: "Aportes de autónomos" },
  { campo: "otrosGastos", titulo: "Otros gastos deducibles de la actividad", ayuda: "Gastos que no están en Compras: sueldos y cargas sociales, Ingresos Brutos pagado, impuesto al cheque, intereses…", ejemplo: "Sueldos y cargas sociales" },
  { campo: "anticipos", titulo: "Anticipos pagados del año", ayuda: "Lo que se pagó de anticipos de Ganancias de este período.", ejemplo: "Anticipo 1" },
  { campo: "otrosPagosACuenta", titulo: "Otros pagos a cuenta", ayuda: "Percepciones de Ganancias, saldo a favor del año anterior, etc. (las retenciones sufridas ya se toman de Cobros).", ejemplo: "Saldo a favor DDJJ anterior" },
];

export default function ModalDatosGanancias({ open, anio, datos, onClose, onSaved }: Props) {
  const { notify } = useFeedback();
  const [form, setForm] = useState<Form>(aForm(null));
  const [snapshot, setSnapshot] = useState("");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [copiando, setCopiando] = useState(false);

  useEffect(() => {
    if (!open) return;
    const inicial = aForm(datos);
    setForm(inicial);
    setSnapshot(JSON.stringify(inicial));
    setError("");
  }, [open, datos]);

  const setLista = (campo: Lista, filas: FilaConcepto[]) => setForm((p) => ({ ...p, [campo]: filas }));
  const setTramo = (i: number, k: keyof FilaTramo, v: Monto) => setForm((p) => ({ ...p, escala: p.escala.map((t, j) => (j === i ? { ...t, [k]: v } : t)) }));
  const agregarTramo = () => setForm((p) => {
    const ultimo = p.escala.at(-1);
    return { ...p, escala: [...p.escala, { desde: ultimo ? ultimo.hasta : 0, hasta: "", fijo: "", porcentaje: "" }] };
  });

  const copiarAnterior = async () => {
    setCopiando(true);
    setError("");
    try {
      const previo = await obtenerDatosGanancias(anio - 1);
      if (!previo) {
        setError(`No hay datos cargados de ${anio - 1}.`);
        return;
      }
      const base = aForm(previo);
      setForm((p) => ({ ...p, escala: base.escala, gananciaNoImponible: base.gananciaNoImponible, deduccionEspecial: base.deduccionEspecial, cargasFamilia: base.cargasFamilia, deduccionesGenerales: base.deduccionesGenerales }));
      notify({ type: "info", title: `Copiado de ${anio - 1}`, message: "Revisá los montos con el contador: la escala y las deducciones se actualizan cada año." });
    } catch (e) {
      setError(getErrorMessage(e, "No se pudo copiar el año anterior."));
    } finally {
      setCopiando(false);
    }
  };

  const guardar = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setGuardando(true);
    try {
      await guardarDatosGanancias(anio, form);
      notify({ type: "success", title: `Datos de Ganancias ${anio} guardados` });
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
      size="lg"
      locked={guardando}
      dirty={snapshot !== "" && JSON.stringify(form) !== snapshot}
      title={`Datos de Ganancias ${anio}`}
      description="Los carga el contador con las tablas oficiales del año (se actualizan por IPC). El sistema no inventa ningún valor."
      onClose={onClose}
      footer={(requestClose) => (
        <>
          <Button variant="secondary" onClick={requestClose} disabled={guardando}>Cancelar</Button>
          <Button type="submit" form={FORM_ID} loading={guardando}>Guardar</Button>
        </>
      )}
    >
      <form id={FORM_ID} onSubmit={guardar} noValidate className={styles.lista}>
        {error && <ErrorMessage>{error}</ErrorMessage>}
        <div className={styles.barra}>
          <Button variant="ghost" size="sm" icon={<Copy size={16} />} loading={copiando} onClick={() => void copiarAnterior()}>Copiar escala y deducciones de {anio - 1}</Button>
        </div>

        <fieldset className={styles.bloque}>
          <legend>Escala del art. 94 (anual)</legend>
          <p>Por cada tramo: ganancia desde, hasta (vacío en el último), monto fijo y porcentaje sobre el excedente del "desde".</p>
          {form.escala.map((t, i) => (
            <div key={i} className={styles.filaTramo}>
              <TextField label="Desde" type="number" min="0" step="0.01" inputMode="decimal" value={String(t.desde)} onChange={(e) => setTramo(i, "desde", monto(e.target.value))} />
              <TextField label="Hasta" type="number" min="0" step="0.01" inputMode="decimal" value={String(t.hasta)} placeholder="Sin tope" onChange={(e) => setTramo(i, "hasta", monto(e.target.value))} />
              <TextField label="Monto fijo" type="number" min="0" step="0.01" inputMode="decimal" value={String(t.fijo)} onChange={(e) => setTramo(i, "fijo", monto(e.target.value))} />
              <TextField label="% excedente" type="number" min="0" max="100" step="0.01" inputMode="decimal" value={String(t.porcentaje)} onChange={(e) => setTramo(i, "porcentaje", monto(e.target.value))} />
              <Button variant="ghost" size="sm" iconOnly icon={<Trash2 size={16} />} aria-label={`Quitar tramo ${i + 1}`} onClick={() => setForm((p) => ({ ...p, escala: p.escala.filter((_, j) => j !== i) }))} />
            </div>
          ))}
          <div><Button variant="secondary" size="sm" icon={<Plus size={16} />} onClick={agregarTramo}>Agregar tramo</Button></div>
        </fieldset>

        <fieldset className={styles.bloque}>
          <legend>Deducciones personales</legend>
          <div className={styles.filaConcepto}>
            <TextField label="Ganancia no imponible" type="number" min="0" step="0.01" inputMode="decimal" value={String(form.gananciaNoImponible)} onChange={(e) => setForm((p) => ({ ...p, gananciaNoImponible: monto(e.target.value) }))} />
            <TextField label="Deducción especial" type="number" min="0" step="0.01" inputMode="decimal" value={String(form.deduccionEspecial)} hint="Si corresponde (trabajo personal en la actividad)." onChange={(e) => setForm((p) => ({ ...p, deduccionEspecial: monto(e.target.value) }))} />
          </div>
        </fieldset>

        {LISTAS.map(({ campo, titulo, ayuda, ejemplo }) => (
          <fieldset key={campo} className={styles.bloque}>
            <legend>{titulo}</legend>
            <p>{ayuda}</p>
            {form[campo].map((c, i) => (
              <div key={i} className={styles.filaConcepto}>
                <TextField label="Concepto" value={c.concepto} placeholder={ejemplo} onChange={(e) => setLista(campo, form[campo].map((x, j) => (j === i ? { ...x, concepto: e.target.value } : x)))} />
                <TextField label="Importe anual" type="number" min="0" step="0.01" inputMode="decimal" value={String(c.importe)} onChange={(e) => setLista(campo, form[campo].map((x, j) => (j === i ? { ...x, importe: monto(e.target.value) } : x)))} />
                <Button variant="ghost" size="sm" iconOnly icon={<Trash2 size={16} />} aria-label={`Quitar ${c.concepto || "fila"}`} onClick={() => setLista(campo, form[campo].filter((_, j) => j !== i))} />
              </div>
            ))}
            <div><Button variant="secondary" size="sm" icon={<Plus size={16} />} onClick={() => setLista(campo, [...form[campo], { concepto: "", importe: "" }])}>Agregar</Button></div>
          </fieldset>
        ))}

        <fieldset className={styles.bloque}>
          <legend>Impuesto al cheque (Ley 25.413)</legend>
          <p>Se toma solo de los resúmenes del banco importados. Este porcentaje va como pago a cuenta y el resto se deduce como gasto: 33% en general, 100% para micro y pequeñas empresas con certificado MiPyME.</p>
          <TextField label="Porcentaje que se toma a cuenta (%)" type="number" min="0" max="100" step="1" inputMode="decimal" value={String(form.porcentajeImpuestoCheque)} onChange={(e) => setForm((p) => ({ ...p, porcentajeImpuestoCheque: monto(e.target.value) }))} />
        </fieldset>

        <TextAreaField label="Observaciones" rows={2} value={form.observaciones} onChange={(e) => setForm((p) => ({ ...p, observaciones: e.target.value }))} />
      </form>
    </Modal>
  );
}
