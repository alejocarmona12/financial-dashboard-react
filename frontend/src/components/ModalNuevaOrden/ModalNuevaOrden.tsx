import { useEffect, useState } from "react";
import type { Orden } from "../../types/Orden";
import { crearOrden, actualizarOrden, abrirDocumentoOrden } from "../../services/OrdenService";
import styles from "./ModalNuevaOrden.module.css";
import { AYUDA_ENLACE_CORREO, Button, ErrorMessage, Modal, SelectField, TextAreaField, TextField, layout, useFeedback } from "../ui";
import { getErrorMessage } from "../../utils/errors";
import { focusFirstError } from "../../utils/forms";

interface Props {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  orden?: Orden | null;
}

type Errores = Partial<Record<"numero" | "cliente" | "fecha" | "fechaCobro" | "total", string>>;

const formularioInicial: Orden = {
  numero: "",
  cliente: "",
  finca: "",
  fecha: "",
  estado: "Pendiente",
  total: 0,
  descripcion: "",
  enlaceCorreo: "",
  archivo: null,
  factura: null,
};

const formatearFechaParaInput = (fecha?: string) => {
  if (!fecha) return "";
  const fechaParseada = new Date(fecha);
  return Number.isNaN(fechaParseada.getTime()) ? "" : fechaParseada.toISOString().slice(0, 10);
};

export default function ModalNuevaOrden({ open, onClose, onSuccess, orden }: Props) {
  const { notify } = useFeedback();
  const [formData, setFormData] = useState<Orden>(formularioInicial);
  const [errores, setErrores] = useState<Errores>({});
  const [errorServidor, setErrorServidor] = useState("");
  const [loading, setLoading] = useState(false);
  const [snapshot, setSnapshot] = useState("");

  useEffect(() => {
    if (!open) return;
    const base: Orden = orden
      ? {
          ...orden,
          fecha: formatearFechaParaInput(orden.fecha),
          fechaCobro: formatearFechaParaInput(orden.fechaCobro),
          archivo: orden.archivo ?? null,
          factura: orden.factura ?? null,
        }
      : formularioInicial;
    setFormData(base);
    setSnapshot(JSON.stringify(base));
    setErrores({});
    setErrorServidor("");
  }, [orden, open]);

  const set = <K extends keyof Orden>(campo: K, valor: Orden[K]) => {
    setFormData((prev) => ({ ...prev, [campo]: valor }));
    setErrores((prev) => ({ ...prev, [campo]: undefined }));
  };

  const validarFormulario = () => {
    const nuevos: Errores = {};
    if (!formData.numero.trim()) nuevos.numero = "Ingresá el número de la orden.";
    if (!formData.cliente.trim()) nuevos.cliente = "Ingresá el cliente.";
    if (!formData.fecha) nuevos.fecha = "Ingresá la fecha de la orden.";
    if (formData.estado === "Cobrada" && !formData.fechaCobro) nuevos.fechaCobro = "Ingresá la fecha de cobro.";
    if (!(formData.total > 0)) nuevos.total = "El total debe ser mayor a cero.";
    setErrores(nuevos);
    return Object.keys(nuevos).length === 0;
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorServidor("");
    if (!validarFormulario()) {
      focusFirstError("form-orden");
      return;
    }

    setLoading(true);
    try {
      if (orden?._id) {
        await actualizarOrden(orden._id, formData);
        notify({ type: "success", title: "Orden actualizada", message: `Se guardaron los cambios de ${formData.numero}.` });
      } else {
        await crearOrden(formData);
        notify({ type: "success", title: "Orden creada", message: `La orden ${formData.numero} se registró.` });
      }
      onSuccess();
      onClose();
    } catch (error) {
      // El formulario queda abierto con los datos cargados para poder corregir.
      setErrorServidor(getErrorMessage(error, orden ? "No se pudo actualizar la orden." : "No se pudo crear la orden."));
    } finally {
      setLoading(false);
    }
  };

  const verDocumento = async (tipo: "archivo" | "factura") => {
    if (!formData._id) return;
    try {
      await abrirDocumentoOrden(formData._id, tipo);
    } catch {
      notify({ type: "error", title: "No se pudo abrir el PDF", message: "Es posible que el archivo ya no esté en el servidor." });
    }
  };

  const archivoActual = (tipo: "archivo" | "factura", etiqueta: string) =>
    typeof formData[tipo] === "string" && formData[tipo] ? (
      <>
        {etiqueta}.{" "}
        {formData._id && <Button variant="ghost" size="sm" onClick={() => void verDocumento(tipo)}>Ver PDF</Button>}
      </>
    ) : undefined;

  return (
    <Modal
      open={open}
      size="lg"
      locked={loading}
      dirty={snapshot !== "" && JSON.stringify(formData) !== snapshot}
      title={orden ? `Editar orden ${orden.numero}` : "Nueva orden de compra"}
      description="Los campos con * son obligatorios. Los trabajos, facturas y cobros se cargan desde el expediente de la orden."
      onClose={onClose}
      footer={(requestClose) => (
        <>
          <Button variant="secondary" onClick={requestClose} disabled={loading}>Cancelar</Button>
          <Button type="submit" form="form-orden" loading={loading}>{orden ? "Guardar cambios" : "Crear orden"}</Button>
        </>
      )}
    >
      <form id="form-orden" onSubmit={handleSubmit} noValidate className={layout.formGrid}>
        {errorServidor && <div className={layout.formFull}><ErrorMessage>{errorServidor}</ErrorMessage></div>}
        <TextField label="N.º de orden" required value={formData.numero} onChange={(e) => set("numero", e.target.value)} placeholder="Ej. ALSA-00002740" error={errores.numero} />
        <TextField label="Cliente" required value={formData.cliente} onChange={(e) => set("cliente", e.target.value)} placeholder="Ej. Argenti Lemon" error={errores.cliente} />
        <TextField label="Finca / establecimiento" value={formData.finca ?? ""} onChange={(e) => set("finca", e.target.value)} placeholder="Ej. Ucuchacra" />
        <TextField label="Fecha de la orden" required type="date" value={formData.fecha} onChange={(e) => set("fecha", e.target.value)} error={errores.fecha} />
        <SelectField label="Estado" value={formData.estado} onChange={(e) => set("estado", e.target.value as Orden["estado"])}>
          <option value="Pendiente">Pendiente</option>
          <option value="Facturada">Facturada</option>
          <option value="Cobrada">Cobrada</option>
          <option value="Cancelada">Cancelada</option>
        </SelectField>
        {formData.estado === "Cobrada" && (
          <TextField label="Fecha de cobro" required type="date" value={formData.fechaCobro ?? ""} onChange={(e) => set("fechaCobro", e.target.value)} error={errores.fechaCobro} />
        )}
        <TextField
          label="Total de la orden"
          required
          type="number"
          min="0"
          step="0.01"
          inputMode="decimal"
          value={formData.total === 0 ? "" : formData.total}
          onChange={(e) => set("total", Number(e.target.value))}
          placeholder="0,00"
          hint="Si cargás trabajos en el expediente, el total se calcula automáticamente a partir de ellos."
          error={errores.total}
        />
        <div className={layout.formFull}>
          <TextField
            label="Link al correo con el PDF de la OC"
            type="url"
            inputMode="url"
            placeholder="https://mail.google.com/mail/u/0/#inbox/…"
            value={formData.enlaceCorreo ?? ""}
            onChange={(e) => set("enlaceCorreo", e.target.value)}
            hint={AYUDA_ENLACE_CORREO}
          />
        </div>
        {orden && ((typeof formData.archivo === "string" && formData.archivo) || (typeof formData.factura === "string" && formData.factura)) && (
          <div className={layout.formFull}>
            <span className="visually-hidden">PDF cargados anteriormente</span>
            {typeof formData.archivo === "string" && formData.archivo && <p className={styles.anterior}>{archivoActual("archivo", "PDF de la OC (subido antes)")}</p>}
            {typeof formData.factura === "string" && formData.factura && <p className={styles.anterior}>{archivoActual("factura", "PDF de factura (subido antes)")}</p>}
          </div>
        )}
        <div className={layout.formFull}>
          <TextAreaField label="Descripción" rows={4} value={formData.descripcion} onChange={(e) => set("descripcion", e.target.value)} placeholder="Detalle de los trabajos, período, observaciones…" />
        </div>
      </form>
    </Modal>
  );
}
