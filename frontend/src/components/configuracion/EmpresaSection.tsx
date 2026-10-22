import { useEffect, useState } from "react";
import { Building2 } from "lucide-react";
import { CONDICIONES_IVA, type Empresa } from "../../types/Configuracion";
import { guardarEmpresa, obtenerEmpresa } from "../../services/ConfiguracionService";
import { Button, Card, ErrorMessage, SelectField, Skeleton, TextField, layout, useFeedback } from "../ui";
import { getErrorMessage } from "../../utils/errors";
import { puedeEditar } from "../../utils/permisos";
import { focusFirstError } from "../../utils/forms";
import styles from "./CatalogoSection.module.css";

const VACIA: Empresa = {
  razonSocial: "",
  nombreFantasia: "",
  cuit: "",
  condicionIva: "",
  ingresosBrutos: "",
  domicilio: "",
  puntoVenta: "",
  inicioActividades: "",
  email: "",
  telefono: "",
  plazoCobroDias: 20,
};

const aFormulario = (empresa: Empresa): Empresa => ({
  ...VACIA,
  ...empresa,
  inicioActividades: empresa.inicioActividades ? String(empresa.inicioActividades).slice(0, 10) : "",
});

export default function EmpresaSection() {
  const { notify } = useFeedback();
  const [form, setForm] = useState<Empresa>(VACIA);
  const [original, setOriginal] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [errorRazon, setErrorRazon] = useState<string | undefined>();
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let activo = true;
    obtenerEmpresa()
      .then((empresa) => {
        if (!activo) return;
        const datos = aFormulario(empresa);
        setForm(datos);
        setOriginal(JSON.stringify(datos));
      })
      .catch((requestError) => activo && setError(getErrorMessage(requestError, "No se pudieron cargar los datos de la empresa.")))
      .finally(() => activo && setLoading(false));
    return () => {
      activo = false;
    };
  }, []);

  const set = <K extends keyof Empresa>(campo: K, valor: Empresa[K]) => {
    setForm((prev) => ({ ...prev, [campo]: valor }));
    if (campo === "razonSocial") setErrorRazon(undefined);
  };

  const guardar = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (!form.razonSocial.trim()) {
      setErrorRazon("Razón social: completá este dato.");
      focusFirstError("form-empresa");
      return;
    }
    setGuardando(true);
    try {
      const guardada = aFormulario(await guardarEmpresa(form));
      setForm(guardada);
      setOriginal(JSON.stringify(guardada));
      notify({ type: "success", title: "Datos de la empresa guardados" });
    } catch (requestError) {
      setError(getErrorMessage(requestError, "No se pudieron guardar los datos."));
    } finally {
      setGuardando(false);
    }
  };

  const cambiado = original !== "" && JSON.stringify(form) !== original;

  return (
    <Card
      title={<span className={styles.title}><Building2 size={18} />Datos de la empresa</span>}
      subtitle="Se usan en presupuestos, facturas y reportes. Completalos con los datos fiscales reales."
    >
      {loading ? (
        <Skeleton lines={4} />
      ) : (
        <form id="form-empresa" onSubmit={guardar} noValidate className={layout.formGrid}>
          {error && <div className={layout.formFull}><ErrorMessage>{error}</ErrorMessage></div>}
          <TextField label="Razón social" required value={form.razonSocial} error={errorRazon} onChange={(e) => set("razonSocial", e.target.value)} />
          <TextField label="Nombre de fantasía" value={form.nombreFantasia} placeholder="Ledesma · Poda y Servicios" onChange={(e) => set("nombreFantasia", e.target.value)} />
          <TextField label="CUIT" value={form.cuit} inputMode="numeric" placeholder="XX-XXXXXXXX-X" hint="11 dígitos; se verifica el dígito verificador." onChange={(e) => set("cuit", e.target.value)} />
          <SelectField label="Condición frente al IVA" value={form.condicionIva} onChange={(e) => set("condicionIva", e.target.value)}>
            <option value="">Sin especificar</option>
            {CONDICIONES_IVA.map((condicion) => <option key={condicion} value={condicion}>{condicion}</option>)}
          </SelectField>
          <TextField label="Ingresos Brutos (N.º)" value={form.ingresosBrutos} onChange={(e) => set("ingresosBrutos", e.target.value)} />
          <TextField label="Punto de venta" value={form.puntoVenta} inputMode="numeric" placeholder="00001" onChange={(e) => set("puntoVenta", e.target.value)} />
          <TextField label="Inicio de actividades" type="date" value={form.inicioActividades ?? ""} onChange={(e) => set("inicioActividades", e.target.value)} />
          <TextField label="Teléfono" type="tel" value={form.telefono} onChange={(e) => set("telefono", e.target.value)} />
          <div className={layout.formFull}>
            <TextField label="Domicilio fiscal" value={form.domicilio} onChange={(e) => set("domicilio", e.target.value)} />
          </div>
          <TextField label="Email" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} />
          <TextField
            label="Plazo de cobro (días)"
            type="number"
            min="0"
            max="365"
            step="1"
            inputMode="numeric"
            hint="Días desde que se factura hasta que el cliente acredita el pago. Se usa para avisar cobros atrasados."
            value={form.plazoCobroDias === undefined || form.plazoCobroDias === "" ? "" : String(form.plazoCobroDias)}
            onChange={(e) => set("plazoCobroDias", e.target.value === "" ? "" : Number(e.target.value))}
          />
          <div className={layout.formFull}>
            {puedeEditar("configuracion") ? <Button type="submit" loading={guardando} disabled={!cambiado && original !== ""}>Guardar datos</Button> : <p>Solo el dueño puede modificar estos datos.</p>}
          </div>
        </form>
      )}
    </Card>
  );
}
