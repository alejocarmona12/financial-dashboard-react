import { useEffect, useMemo, useState } from "react";
import { AYUDA_ENLACE_CORREO, Button, ErrorMessage, Modal, SelectField, TextAreaField, TextField, layout, useFeedback } from "../ui";
import type { Maquina } from "../../types/Configuracion";
import {
  CAMPOS_ALICUOTA, DESTINOS_COMPRA, TIPOS_COMPROBANTE, discriminaIva,
  type Compra, type CompraInput, type Proveedor,
} from "../../types/Compra";
import { actualizarCompra, crearCompra } from "../../services/CompraService";
import { getErrorMessage } from "../../utils/errors";
import { focusFirstError } from "../../utils/forms";
import { formatMoney, todayInputValue } from "../../utils/format";
import styles from "./Compras.module.css";

interface Props {
  open: boolean;
  compra: Compra | null;
  maquinas: Maquina[];
  proveedores: Proveedor[];
  onClose: () => void;
  onSaved: () => void;
}

const FORM_ID = "form-compra";
type Monto = number | "";
type Errores = Partial<Record<"fecha" | "tipoCodigo" | "puntoVenta" | "numero" | "proveedorNombre" | "total" | "maquinaId", string>>;

const alicuotasVacias = () => Object.fromEntries(CAMPOS_ALICUOTA.map((c) => [c, ""])) as CompraInput["alicuotas"];

const vacio = (): CompraInput => ({
  fecha: todayInputValue(), tipoCodigo: 1, puntoVenta: "", numero: "", cae: "", proveedorCuit: "", proveedorNombre: "",
  alicuotas: alicuotasVacias(), noGravado: "", exento: "", otrosTributos: "", percepcionIva: "", percepcionIibb: "", total: "",
  destino: "Gasto general", maquinaId: "", descripcion: "", enlaceCorreo: "", observaciones: "",
});

const montoForm = (n: number | undefined): Monto => (n ? n : "");

const desde = (c: Compra): CompraInput => ({
  fecha: c.fecha.slice(0, 10), tipoCodigo: c.tipoCodigo, puntoVenta: c.sinNumero ? "" : c.puntoVenta, numero: c.sinNumero ? "" : c.numero, cae: c.cae ?? "",
  proveedorCuit: c.proveedorCuit ?? "", proveedorNombre: c.proveedorNombre,
  alicuotas: Object.fromEntries(CAMPOS_ALICUOTA.map((k) => [k, montoForm(c.alicuotas?.[k])])) as CompraInput["alicuotas"],
  noGravado: montoForm(c.noGravado), exento: montoForm(c.exento), otrosTributos: montoForm(c.otrosTributos),
  percepcionIva: montoForm(c.percepcionIva), percepcionIibb: montoForm(c.percepcionIibb), total: c.total,
  destino: c.destino, maquinaId: c.maquinaId ?? "", descripcion: c.descripcion ?? "", enlaceCorreo: c.enlaceCorreo ?? "", observaciones: c.observaciones ?? "",
});

const n = (v: Monto) => (v === "" ? 0 : Number(v));
const r2 = (v: number) => Math.round(v * 100) / 100;

// Alícuotas que se muestran siempre; las demás solo si el comprobante las trae.
const FILAS_ALICUOTA = [
  { etiqueta: "21%", neto: "neto21", iva: "iva21", tasa: 0.21 },
  { etiqueta: "10,5%", neto: "neto105", iva: "iva105", tasa: 0.105 },
  { etiqueta: "27%", neto: "neto27", iva: "iva27", tasa: 0.27 },
  { etiqueta: "5%", neto: "neto5", iva: "iva5", tasa: 0.05, opcional: true },
  { etiqueta: "2,5%", neto: "neto25", iva: "iva25", tasa: 0.025, opcional: true },
] as const;

export default function ModalCompra({ open, compra, maquinas, proveedores, onClose, onSaved }: Props) {
  const { notify } = useFeedback();
  const [form, setForm] = useState<CompraInput>(vacio);
  const [snapshot, setSnapshot] = useState("");
  const [errores, setErrores] = useState<Errores>({});
  const [errorServidor, setErrorServidor] = useState("");
  const [guardando, setGuardando] = useState(false);
  const deArca = compra?.origen === "arca";

  useEffect(() => {
    if (!open) return;
    const inicial = compra ? desde(compra) : vacio();
    setForm(inicial);
    setSnapshot(JSON.stringify(inicial));
    setErrores({});
    setErrorServidor("");
  }, [open, compra]);

  const set = <K extends keyof CompraInput>(campo: K, valor: CompraInput[K]) => {
    setForm((prev) => ({ ...prev, [campo]: valor }));
    setErrores((prev) => ({ ...prev, [campo]: undefined }));
  };
  const setAlicuota = (campo: (typeof CAMPOS_ALICUOTA)[number], valor: Monto) => setForm((prev) => ({ ...prev, alicuotas: { ...prev.alicuotas, [campo]: valor } }));
  const monto = (v: string): Monto => (v === "" ? "" : Number(v));

  const tipo = TIPOS_COMPROBANTE.find((t) => t.codigo === form.tipoCodigo);
  const conIva = discriminaIva(tipo?.letra ?? "");
  const netoGravado = r2(["neto0", "neto25", "neto5", "neto105", "neto21", "neto27"].reduce((s, k) => s + n(form.alicuotas[k as keyof CompraInput["alicuotas"]]), 0));
  const totalIva = r2(["iva25", "iva5", "iva105", "iva21", "iva27"].reduce((s, k) => s + n(form.alicuotas[k as keyof CompraInput["alicuotas"]]), 0));
  const otros = r2(Math.max(n(form.otrosTributos), n(form.percepcionIva) + n(form.percepcionIibb)));
  const suma = r2((conIva ? netoGravado + totalIva : 0) + n(form.noGravado) + n(form.exento) + otros);
  const cierra = !conIva || form.total === "" || Math.abs(suma - n(form.total)) <= 1;
  const sinClasificar = r2(n(deArca ? (compra?.otrosTributos ?? 0) : otros) - n(form.percepcionIva) - n(form.percepcionIibb));

  const proveedorPorNombre = useMemo(() => new Map(proveedores.map((p) => [p.razonSocial.toLowerCase(), p])), [proveedores]);
  const elegirProveedor = (nombre: string) => {
    set("proveedorNombre", nombre);
    const p = proveedorPorNombre.get(nombre.trim().toLowerCase());
    if (p?.cuit && !form.proveedorCuit) set("proveedorCuit", p.cuit);
  };

  const guardar = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorServidor("");
    const nuevos: Errores = {};
    if (!deArca) {
      if (!form.fecha) nuevos.fecha = "Fecha: completá este dato.";
      if (form.tipoCodigo === "") nuevos.tipoCodigo = "Tipo: elegí una opción.";
      // Los tickets y comprobantes informales pueden ir sin número.
      const puedeSinNumero = form.tipoCodigo === 83 || form.tipoCodigo === 0;
      if (form.puntoVenta === "" && !puedeSinNumero) nuevos.puntoVenta = "Punto de venta: completá este dato.";
      if (form.numero === "" && !puedeSinNumero) nuevos.numero = "Número: completá este dato.";
      if (!form.proveedorNombre.trim()) nuevos.proveedorNombre = "Proveedor: completá este dato.";
      if (form.total === "" || n(form.total) <= 0) nuevos.total = "Total: ingresá el total del comprobante.";
      else if (!cierra) nuevos.total = `Los importes suman ${formatMoney(suma, 2)}: revisá neto, IVA y total.`;
    }
    if (form.destino === "Mantenimiento de máquina" && !form.maquinaId) nuevos.maquinaId = "Máquina: elegí a cuál corresponde.";
    setErrores(nuevos);
    if (Object.values(nuevos).some(Boolean)) {
      focusFirstError(FORM_ID);
      return;
    }
    setGuardando(true);
    try {
      if (compra) await actualizarCompra(compra._id, deArca
        ? { destino: form.destino, maquinaId: form.maquinaId, descripcion: form.descripcion, percepcionIva: form.percepcionIva, percepcionIibb: form.percepcionIibb, enlaceCorreo: form.enlaceCorreo, observaciones: form.observaciones }
        : form);
      else await crearCompra(form);
      notify({ type: "success", title: compra ? "Compra actualizada" : "Compra registrada" });
      onSaved();
    } catch (e) {
      setErrorServidor(getErrorMessage(e, "No se pudo guardar la compra."));
    } finally {
      setGuardando(false);
    }
  };

  const maquinasVisibles = maquinas.filter((m) => m.activo || m._id === form.maquinaId);
  const filasAlicuota = FILAS_ALICUOTA.filter((f) => !("opcional" in f) || n(form.alicuotas[f.neto]) || n(form.alicuotas[f.iva]));

  return (
    <Modal
      open={open}
      size="lg"
      locked={guardando}
      dirty={snapshot !== "" && JSON.stringify(form) !== snapshot}
      title={compra ? (deArca ? "Clasificar compra" : "Editar compra") : "Registrar compra"}
      description={deArca ? "Importada de ARCA: los importes no se pueden cambiar. Podés clasificar las percepciones y el destino." : "Cargá los importes tal como figuran en la factura. No se calcula ningún impuesto."}
      onClose={onClose}
      footer={(requestClose) => (
        <>
          <Button variant="secondary" onClick={requestClose} disabled={guardando}>Cancelar</Button>
          <Button type="submit" form={FORM_ID} loading={guardando}>{compra ? "Guardar cambios" : "Registrar"}</Button>
        </>
      )}
    >
      <form id={FORM_ID} onSubmit={guardar} noValidate className={layout.formGrid}>
        {errorServidor && <div className={layout.formFull}><ErrorMessage>{errorServidor}</ErrorMessage></div>}
        <TextField label="Proveedor" required list="proveedores-compra" disabled={deArca} value={form.proveedorNombre} error={errores.proveedorNombre} placeholder="Razón social" onChange={(e) => elegirProveedor(e.target.value)} />
        <datalist id="proveedores-compra">{proveedores.map((p) => <option key={p._id} value={p.razonSocial} />)}</datalist>
        <TextField label="CUIT del proveedor" inputMode="numeric" disabled={deArca} value={form.proveedorCuit} placeholder="XX-XXXXXXXX-X" hint="Opcional en tiques sin CUIT." onChange={(e) => set("proveedorCuit", e.target.value)} />
        <SelectField label="Tipo de comprobante" required disabled={deArca} value={String(form.tipoCodigo)} error={errores.tipoCodigo} onChange={(e) => set("tipoCodigo", e.target.value === "" ? "" : Number(e.target.value))}>
          {deArca && !tipo && <option value={String(form.tipoCodigo)}>{compra?.tipo}</option>}
          {TIPOS_COMPROBANTE.map((t) => <option key={t.codigo} value={t.codigo}>{t.nombre}</option>)}
        </SelectField>
        <TextField label="Fecha" type="date" required disabled={deArca} value={form.fecha} error={errores.fecha} onChange={(e) => set("fecha", e.target.value)} />
        <TextField label="Punto de venta" type="number" min="0" step="1" inputMode="numeric" required disabled={deArca} value={String(form.puntoVenta)} error={errores.puntoVenta} placeholder="Ej. 3" onChange={(e) => set("puntoVenta", monto(e.target.value))} />
        <TextField label="Número" type="number" min="0" step="1" inputMode="numeric" required disabled={deArca} value={String(form.numero)} error={errores.numero} placeholder="Ej. 12345" onChange={(e) => set("numero", monto(e.target.value))} />

        {conIva ? (
          <fieldset className={`${layout.formFull} ${styles.bloque}`}>
            <legend>Neto e IVA por alícuota</legend>
            <div className={styles.alicuotas}>
              {filasAlicuota.map((f) => {
                const esperado = r2(n(form.alicuotas[f.neto]) * f.tasa);
                const ivaCargado = n(form.alicuotas[f.iva]);
                const difiere = n(form.alicuotas[f.neto]) > 0 && Math.abs(esperado - ivaCargado) > 1;
                return (
                  <div key={f.etiqueta} className={styles.alicuotaFila}>
                    <TextField label={`Neto gravado ${f.etiqueta}`} type="number" min="0" step="0.01" inputMode="decimal" disabled={deArca} value={String(form.alicuotas[f.neto])} onChange={(e) => setAlicuota(f.neto, monto(e.target.value))} />
                    <TextField label={`IVA ${f.etiqueta}`} type="number" min="0" step="0.01" inputMode="decimal" disabled={deArca} value={String(form.alicuotas[f.iva])}
                      hint={difiere && !deArca ? `Con ese neto, el ${f.etiqueta} da ${formatMoney(esperado, 2)}. Verificá la factura.` : undefined}
                      onChange={(e) => setAlicuota(f.iva, monto(e.target.value))} />
                  </div>
                );
              })}
            </div>
          </fieldset>
        ) : (
          <p className={`${layout.formFull} ${styles.nota}`}>Un comprobante {tipo?.letra || "sin letra"} no discrimina IVA: no da crédito fiscal. Cargá el total; cuenta como gasto para Ganancias.</p>
        )}

        {deArca && (compra?.otrosConceptos ?? 0) > 0 && (
          <p className={`${layout.formFull} ${styles.aviso}`}>El total incluye {formatMoney(compra?.otrosConceptos ?? 0, 2)} que ARCA no detalla (en tiques de combustible, los impuestos al combustible). No da crédito fiscal y cuenta como gasto en Ganancias.</p>
        )}
        <TextField label="No gravado" type="number" min="0" step="0.01" inputMode="decimal" disabled={deArca} value={String(form.noGravado)} onChange={(e) => set("noGravado", monto(e.target.value))} />
        <TextField label="Exento" type="number" min="0" step="0.01" inputMode="decimal" disabled={deArca} value={String(form.exento)} onChange={(e) => set("exento", monto(e.target.value))} />
        <TextField label="Percepción de IVA" type="number" min="0" step="0.01" inputMode="decimal" value={String(form.percepcionIva)} hint="Se descuenta del IVA a pagar." onChange={(e) => set("percepcionIva", monto(e.target.value))} />
        <TextField label="Percepción de IIBB" type="number" min="0" step="0.01" inputMode="decimal" value={String(form.percepcionIibb)} hint="Se descuenta de Ingresos Brutos." onChange={(e) => set("percepcionIibb", monto(e.target.value))} />
        <TextField label="Otros tributos (total)" type="number" min="0" step="0.01" inputMode="decimal" disabled={deArca} value={String(form.otrosTributos)}
          hint={sinClasificar > 0.009 ? `${formatMoney(sinClasificar, 2)} sin clasificar como IVA o IIBB.` : "Si lo dejás vacío, es la suma de las percepciones."}
          onChange={(e) => set("otrosTributos", monto(e.target.value))} />
        <TextField label="Total del comprobante" type="number" min="0" step="0.01" inputMode="decimal" required disabled={deArca} value={String(form.total)} error={errores.total}
          hint={conIva && !deArca && form.total !== "" ? (cierra ? `Cierra: la suma da ${formatMoney(suma, 2)}.` : `La suma da ${formatMoney(suma, 2)}.`) : undefined}
          onChange={(e) => set("total", monto(e.target.value))} />

        <SelectField label="Destino" value={form.destino} onChange={(e) => set("destino", e.target.value as CompraInput["destino"])} hint={form.destino === "Bien de uso" ? "Una máquina o equipo: para Ganancias se amortiza, no es gasto del año." : undefined}>
          {DESTINOS_COMPRA.map((d) => <option key={d} value={d}>{d}</option>)}
        </SelectField>
        {(form.destino === "Mantenimiento de máquina" || form.destino === "Combustible") ? (
          <SelectField label="Máquina" required={form.destino === "Mantenimiento de máquina"} value={form.maquinaId} error={errores.maquinaId} onChange={(e) => set("maquinaId", e.target.value)}>
            <option value="">{form.destino === "Combustible" ? "Sin máquina en particular" : "Elegí la máquina"}</option>
            {maquinasVisibles.map((m) => <option key={m._id} value={m._id}>{m.nombre}{m.patente && !m.nombre.includes(m.patente) ? ` (${m.patente})` : ""}</option>)}
          </SelectField>
        ) : <span />}
        <div className={layout.formFull}>
          <TextField label="Qué se compró" value={form.descripcion} placeholder="Ej.: hierro y electrodos para el cabezal" onChange={(e) => set("descripcion", e.target.value)} />
        </div>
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
