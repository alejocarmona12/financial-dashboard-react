import { useEffect, useMemo, useState } from "react";
import { FileUp, X } from "lucide-react";
import { Button, ErrorMessage, Modal, StatusBadge, Table, Tabs, cell, useFeedback } from "../ui";
import type { FilaArca, PlanArca } from "../../types/Compra";
import { analizarArca, importarArca } from "../../services/CompraService";
import { getErrorMessage } from "../../utils/errors";
import { formatDate, formatMoney } from "../../utils/format";
import styles from "./Compras.module.css";

interface Props {
  open: boolean;
  onClose: () => void;
  onImported: (tipo: PlanArca["tipoArchivo"], anios: number[]) => void;
}

type Vista = "nuevo" | "existe" | "error";
const ETIQUETA: Record<Vista, string> = { nuevo: "Nuevos", existe: "Ya cargados", error: "Con errores" };
const signo = (f: FilaArca, n: number) => (f.notaCredito ? -n : n);

interface Archivo {
  clave: string;
  archivo: File;
  plan?: PlanArca;
  error?: string;
  analizando: boolean;
}

// Importa uno o varios archivos de "Mis Comprobantes" (por ejemplo Recibidos y Emitidos juntos).
export default function ModalImportarArca({ open, onClose, onImported }: Props) {
  const { notify } = useFeedback();
  const [archivos, setArchivos] = useState<Archivo[]>([]);
  const [activo, setActivo] = useState("");
  const [vista, setVista] = useState<Vista>("nuevo");
  const [error, setError] = useState("");
  const [importando, setImportando] = useState(false);

  useEffect(() => {
    if (!open) return;
    setArchivos([]);
    setActivo("");
    setError("");
    setVista("nuevo");
  }, [open]);

  const elegir = (lista: FileList | null) => {
    if (!lista?.length) return;
    setError("");
    const nuevos = [...lista].slice(0, 4).map((archivo, i) => ({ clave: `${Date.now()}-${i}-${archivo.name}`, archivo, analizando: true }));
    setArchivos((prev) => [...prev, ...nuevos].slice(-4));
    if (!activo) setActivo(nuevos[0].clave);
    for (const a of nuevos) {
      analizarArca(a.archivo)
        .then((plan) => setArchivos((prev) => prev.map((x) => (x.clave === a.clave ? { ...x, plan, analizando: false } : x))))
        .catch((e) => setArchivos((prev) => prev.map((x) => (x.clave === a.clave ? { ...x, error: getErrorMessage(e, "No se pudo leer el archivo."), analizando: false } : x))));
    }
  };

  const quitar = (clave: string) => {
    setArchivos((prev) => prev.filter((x) => x.clave !== clave));
    if (activo === clave) setActivo("");
  };

  const listos = archivos.filter((a) => a.plan && a.plan.resumen.nuevos > 0);
  const nuevosTotal = listos.reduce((s, a) => s + (a.plan?.resumen.nuevos ?? 0), 0);
  const analizando = archivos.some((a) => a.analizando);

  const confirmar = async () => {
    setImportando(true);
    setError("");
    const anios = new Set<number>();
    let ultimoTipo: PlanArca["tipoArchivo"] = "recibidos";
    const partes: string[] = [];
    try {
      // Uno por uno: el servidor vuelve a analizar cada archivo antes de guardar.
      for (const a of listos) {
        const { resultado, plan } = await importarArca(a.archivo);
        plan.anios.forEach((x) => anios.add(x));
        ultimoTipo = plan.tipoArchivo;
        partes.push(`${resultado?.creados ?? 0} ${plan.tipoArchivo === "recibidos" ? "compras" : "ventas"}`);
      }
      notify({ type: "success", title: `Importado: ${partes.join(" y ")}`, message: "Lo que ya estaba cargado no se repitió." });
      onImported(listos.length > 1 ? "recibidos" : ultimoTipo, [...anios]);
    } catch (e) {
      setError(getErrorMessage(e, "No se pudo importar. Revisá la vista previa y probá de nuevo."));
    } finally {
      setImportando(false);
    }
  };

  const actual = archivos.find((a) => a.clave === activo) ?? archivos.find((a) => a.plan) ?? archivos[0];
  const plan = actual?.plan;
  const filas = useMemo(() => (plan ? plan.filas.filter((f) => f.estado === vista) : []), [plan, vista]);
  const recibidos = plan?.tipoArchivo === "recibidos";
  const r = plan?.resumen;

  return (
    <Modal
      open={open}
      size="lg"
      locked={importando}
      title="Importar comprobantes de ARCA"
      description="ARCA → Mis Comprobantes → Recibidos y Emitidos → Exportar a Excel. Podés elegir los dos archivos juntos. No se guarda nada hasta que confirmes, y lo que ya está cargado no se repite."
      onClose={onClose}
      footer={(requestClose) => (
        <>
          <Button variant="secondary" onClick={requestClose} disabled={importando}>Cancelar</Button>
          <Button onClick={() => void confirmar()} loading={importando} disabled={!nuevosTotal || analizando}>
            {nuevosTotal ? `Importar ${nuevosTotal} ${nuevosTotal === 1 ? "comprobante" : "comprobantes"}` : "Importar"}
          </Button>
        </>
      )}
    >
      <div className={styles.importar}>
        <label className={styles.subida}>
          <FileUp size={20} aria-hidden="true" />
          <span><strong>Elegir archivos de ARCA (.xlsx)</strong><small>«Mis Comprobantes Recibidos» y/o «Emitidos». Podés seleccionar los dos a la vez.</small></span>
          <input type="file" multiple accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => { elegir(e.target.files); e.target.value = ""; }} />
        </label>
        {error && <ErrorMessage>{error}</ErrorMessage>}

        {archivos.length > 0 && (
          <ul className={styles.archivos}>
            {archivos.map((a) => (
              <li key={a.clave} className={a.clave === actual?.clave ? styles.archivoActivo : undefined}>
                <button type="button" className={styles.archivoBoton} onClick={() => setActivo(a.clave)}>
                  <strong>{a.plan ? (a.plan.tipoArchivo === "recibidos" ? "Recibidos (compras)" : "Emitidos (ventas)") : a.archivo.name}</strong>
                  <small>
                    {a.analizando ? "Analizando…" : a.error ? a.error : a.plan ? `${a.plan.resumen.nuevos} nuevos · ${a.plan.resumen.existentes} ya cargados${a.plan.resumen.errores ? ` · ${a.plan.resumen.errores} con errores` : ""}${a.plan.desde ? ` · ${formatDate(a.plan.desde)} al ${formatDate(a.plan.hasta)}` : ""}` : ""}
                  </small>
                </button>
                <Button variant="ghost" size="sm" iconOnly icon={<X size={16} />} aria-label={`Quitar ${a.archivo.name}`} onClick={() => quitar(a.clave)} disabled={importando} />
              </li>
            ))}
          </ul>
        )}

        {plan && r && (
          <>
            <div className={styles.planCabecera}>
              <strong>{recibidos ? "Comprobantes recibidos (compras)" : "Comprobantes emitidos (ventas)"}</strong>
              {plan.cuitArchivo && <span>CUIT {plan.cuitArchivo}</span>}
              {plan.desde && <span>{plan.anios.length === 1 ? `Año ${plan.anios[0]}` : `Años ${plan.anios.join(", ")}`} · del {formatDate(plan.desde)} al {formatDate(plan.hasta)}</span>}
            </div>
            {plan.advertencias.map((a) => <p key={a} className={styles.aviso}>{a}</p>)}
            <dl className={styles.resumen}>
              <div><dt>Nuevos</dt><dd>{r.nuevos}</dd></div>
              <div><dt>Ya cargados</dt><dd>{r.existentes}</dd></div>
              <div><dt>Con errores</dt><dd>{r.errores}</dd></div>
              {recibidos ? <div><dt>Proveedores nuevos</dt><dd>{r.proveedoresNuevos}</dd></div> : <div><dt>Vinculados a facturas</dt><dd>{r.vinculadas}</dd></div>}
              <div><dt>Neto gravado</dt><dd>{formatMoney(r.netoNuevo, 2)}</dd></div>
              <div><dt>{recibidos ? "IVA crédito fiscal" : "IVA débito fiscal"}</dt><dd>{formatMoney(recibidos ? r.creditoFiscalNuevo : r.ivaNuevo, 2)}</dd></div>
              {recibidos && <div><dt>Otros tributos</dt><dd>{formatMoney(r.otrosTributosNuevo, 2)}</dd></div>}
              <div><dt>Total</dt><dd>{formatMoney(r.totalNuevo, 2)}</dd></div>
            </dl>
            {recibidos && r.otrosTributosNuevo !== 0 && (
              <p className={styles.nota}>ARCA no separa si los «otros tributos» son percepciones de IVA o de IIBB. Después de importar, clasificalos en cada compra.</p>
            )}
            {plan.filas.some((f) => f.estado === "nuevo" && f.advertencia) && (
              <p className={styles.aviso}>{plan.filas.filter((f) => f.estado === "nuevo" && f.advertencia).length} comprobantes nuevos tienen un aviso (se importan igual, tal como figuran en ARCA).</p>
            )}
            <Tabs<Vista>
              label="Comprobantes del archivo"
              tabs={(["nuevo", "existe", "error"] as Vista[]).map((v) => ({ id: v, label: ETIQUETA[v], count: plan.filas.filter((f) => f.estado === v).length }))}
              active={vista}
              onChange={setVista}
            />
            {filas.length === 0 ? (
              <p className={styles.nota}>No hay comprobantes en esta lista.</p>
            ) : (
              <div className={styles.tablaPlan}>
                <Table caption="Vista previa" minWidth={760} columns={[{ label: "Fecha" }, { label: "Comprobante" }, { label: recibidos ? "Proveedor" : "Cliente" }, { label: "IVA", align: "right" }, { label: "Total", align: "right" }, { label: "Detalle" }]}>
                  {filas.slice(0, 300).map((f) => (
                    <tr key={f.fila}>
                      <td data-label="Fecha">{formatDate(f.fecha)}</td>
                      <td data-label="Comprobante"><div className={cell.stack}><span>{f.tipo}</span><small className={styles.mono}>{String(f.puntoVenta).padStart(5, "0")}-{String(f.numero).padStart(8, "0")}</small></div></td>
                      <td data-label={recibidos ? "Proveedor" : "Cliente"}><div className={cell.stack}><span>{f.nombre}</span><small>{f.cuit}</small></div></td>
                      <td data-label="IVA" className={cell.right}>{formatMoney(signo(f, f.totalIva), 2)}</td>
                      <td data-label="Total" className={`${cell.right} ${cell.strong}`}>{formatMoney(signo(f, f.total), 2)}</td>
                      <td data-label="Detalle">
                        {f.estado === "error" ? <span className={styles.errorTexto}>{f.motivo}</span>
                          : f.advertencia ? <span className={styles.avisoTexto}>{f.advertencia}</span>
                          : f.facturaNumero ? <StatusBadge tone="info" status={`Factura ${f.facturaNumero}`} />
                          : f.estado === "existe" ? <span className={styles.muted}>Ya está cargado</span>
                          : f.letra && !["A", "M"].includes(f.letra) ? <span className={styles.muted}>Sin crédito fiscal</span> : null}
                      </td>
                    </tr>
                  ))}
                </Table>
                {filas.length > 300 && <p className={styles.nota}>Se muestran los primeros 300 de {filas.length}.</p>}
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
