import { useEffect, useMemo, useState } from "react";
import { FileUp } from "lucide-react";
import { Button, ErrorMessage, Modal, StatusBadge, Table, Tabs, cell, useFeedback, type StatusTone } from "../ui";
import { analizarCertificados, aplicarCertificados, type AnalisisCertificados, type EstadoCertificado } from "../../services/CobroService";
import { getErrorMessage } from "../../utils/errors";
import { formatDate, formatMoney } from "../../utils/format";
import styles from "../compras/Compras.module.css";

interface Props {
  open: boolean;
  onClose: () => void;
  onApplied: () => void;
}

type Vista = "cambios" | "revisar" | "ok";
const VISTA_DE: Record<EstadoCertificado, Vista> = {
  completar: "cambios", agregar: "cambios",
  distinto: "revisar", revisar: "revisar", sinCobro: "revisar", error: "revisar",
  cargado: "ok", repetido: "ok",
};
const ETIQUETA_VISTA: Record<Vista, string> = { cambios: "Se van a cargar", revisar: "Para revisar", ok: "Ya cargados" };
const ESTADO: Record<EstadoCertificado, { texto: string; tono: StatusTone }> = {
  cargado: { texto: "Ya cargado", tono: "success" },
  completar: { texto: "Completar número", tono: "info" },
  agregar: { texto: "Agregar retención", tono: "warning" },
  distinto: { texto: "Importe distinto", tono: "danger" },
  revisar: { texto: "Revisar a mano", tono: "danger" },
  sinCobro: { texto: "OP sin cargar", tono: "danger" },
  repetido: { texto: "Archivo repetido", tono: "neutral" },
  error: { texto: "No se pudo leer", tono: "danger" },
};

// Lee los certificados de retención (PDF) que manda el cliente con cada orden de pago y los
// controla contra lo cargado en Cobros. No se guarda nada hasta confirmar.
export default function ModalCertificados({ open, onClose, onApplied }: Props) {
  const { notify } = useFeedback();
  const [archivos, setArchivos] = useState<File[]>([]);
  const [analisis, setAnalisis] = useState<AnalisisCertificados | null>(null);
  const [vista, setVista] = useState<Vista>("cambios");
  const [leyendo, setLeyendo] = useState(false);
  const [aplicando, setAplicando] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setArchivos([]);
    setAnalisis(null);
    setError("");
    setVista("cambios");
  }, [open]);

  const elegir = async (lista: FileList | null) => {
    if (!lista?.length) return;
    // Se suman a los ya elegidos (sin repetir el mismo archivo).
    const todos = [...archivos, ...[...lista].filter((f) => !archivos.some((a) => a.name === f.name && a.size === f.size))].slice(0, 60);
    setArchivos(todos);
    setError("");
    setLeyendo(true);
    try {
      const a = await analizarCertificados(todos);
      setAnalisis(a);
      setVista(a.aplicables ? "cambios" : a.resumen.aRevisar + a.resumen.errores ? "revisar" : "ok");
    } catch (e) {
      setError(getErrorMessage(e, "No se pudieron leer los certificados."));
    } finally {
      setLeyendo(false);
    }
  };

  const aplicar = async () => {
    setAplicando(true);
    setError("");
    try {
      const r = await aplicarCertificados(archivos);
      const partes = [r.agregadas && `${r.agregadas} retenciones agregadas`, r.completadas && `${r.completadas} números de certificado completados`].filter(Boolean);
      notify({ type: "success", title: partes.join(" y ") || "Sin cambios", message: `${r.ordenesActualizadas} órdenes de pago actualizadas.` });
      onApplied();
    } catch (e) {
      setError(getErrorMessage(e, "No se pudieron aplicar los certificados."));
    } finally {
      setAplicando(false);
    }
  };

  const filas = useMemo(() => (analisis ? analisis.filas.filter((f) => VISTA_DE[f.estado] === vista) : []), [analisis, vista]);
  const r = analisis?.resumen;

  return (
    <Modal
      open={open}
      size="lg"
      locked={aplicando}
      title="Leer certificados de retención"
      description="Elegí los PDF de los certificados (Ganancias, IVA, Ingresos Brutos) que manda el cliente con cada orden de pago. Se comparan con lo cargado; no se guarda nada hasta que confirmes y nunca se cambia un importe ya cargado."
      onClose={onClose}
      footer={(requestClose) => (
        <>
          <Button variant="secondary" onClick={requestClose} disabled={aplicando}>Cancelar</Button>
          <Button onClick={() => void aplicar()} loading={aplicando} disabled={!analisis?.aplicables || leyendo}>
            {analisis?.aplicables ? `Aplicar ${analisis.aplicables} ${analisis.aplicables === 1 ? "cambio" : "cambios"}` : "Aplicar"}
          </Button>
        </>
      )}
    >
      <div className={styles.importar}>
        <label className={styles.subida}>
          <FileUp size={20} aria-hidden="true" />
          <span>
            <strong>{archivos.length ? `${archivos.length} ${archivos.length === 1 ? "certificado elegido" : "certificados elegidos"} · agregar más` : "Elegir certificados (.pdf)"}</strong>
            <small>Podés seleccionar varios a la vez. Si un PDF está dos veces, se cuenta una sola.</small>
          </span>
          <input type="file" multiple accept=".pdf,application/pdf" onChange={(e) => { void elegir(e.target.files); e.target.value = ""; }} disabled={leyendo || aplicando} />
        </label>
        {error && <ErrorMessage>{error}</ErrorMessage>}
        {leyendo && <p className={styles.nota}>Leyendo certificados…</p>}

        {analisis && r && (
          <>
            <dl className={styles.resumen}>
              <div><dt>Certificados</dt><dd>{r.total - r.repetidos}</dd></div>
              <div><dt>Ya cargados</dt><dd>{r.cargados}</dd></div>
              <div><dt>Completar número</dt><dd>{r.completar}</dd></div>
              <div><dt>Agregar</dt><dd>{r.agregar}</dd></div>
              <div><dt>Para revisar</dt><dd>{r.aRevisar + r.errores}</dd></div>
              {r.agregar > 0 && <div><dt>Retenciones a agregar</dt><dd>{formatMoney(r.importeAgregar, 2)}</dd></div>}
            </dl>
            {r.agregar > 0 && (
              <p className={styles.aviso}>Agregar una retención baja el neto a cobrar de esa orden de pago. Solo se ofrece en OP que todavía no están cruzadas con el banco.</p>
            )}
            <Tabs<Vista>
              label="Certificados leídos"
              tabs={(["cambios", "revisar", "ok"] as Vista[]).map((v) => ({ id: v, label: ETIQUETA_VISTA[v], count: analisis.filas.filter((f) => VISTA_DE[f.estado] === v).length }))}
              active={vista}
              onChange={setVista}
            />
            {filas.length === 0 ? (
              <p className={styles.nota}>No hay certificados en esta lista.</p>
            ) : (
              <div className={styles.tablaPlan}>
                <Table caption="Certificados" minWidth={820} columns={[{ label: "Certificado" }, { label: "Agente" }, { label: "Orden de pago" }, { label: "Retención", align: "right" }, { label: "Estado" }]}>
                  {filas.map((f, i) => (
                    <tr key={`${f.archivo}-${i}`}>
                      <td data-label="Certificado">
                        {f.certificado ? (
                          <div className={cell.stack}><span>{f.certificado.impuesto} · {formatDate(f.certificado.fecha)}</span><small className={styles.mono}>{f.certificado.numero}</small></div>
                        ) : <small className={styles.mono}>{f.archivo}</small>}
                      </td>
                      <td data-label="Agente">{f.certificado ? <div className={cell.stack}><span>{f.certificado.agente.nombre}</span><small>{f.certificado.agente.cuit}</small></div> : "—"}</td>
                      <td data-label="Orden de pago">
                        {f.certificado ? <div className={cell.stack}><span className={styles.mono}>{f.certificado.ordenPago}</span>{f.cobro && <small>Cargada · bruto {formatMoney(f.cobro.importeBruto, 2)}</small>}</div> : "—"}
                      </td>
                      <td data-label="Retención" className={`${cell.right} ${cell.strong}`}>{f.certificado ? formatMoney(f.certificado.retencion, 2) : "—"}</td>
                      <td data-label="Estado">
                        <div className={cell.stack}>
                          <StatusBadge tone={ESTADO[f.estado].tono} status={ESTADO[f.estado].texto} />
                          <small className={VISTA_DE[f.estado] === "revisar" ? styles.errorTexto : styles.muted}>{f.detalle}</small>
                          {f.avisos.map((a) => <small key={a} className={styles.avisoTexto}>{a}</small>)}
                        </div>
                      </td>
                    </tr>
                  ))}
                </Table>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
