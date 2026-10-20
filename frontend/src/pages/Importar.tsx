import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, CheckCircle2, FileSpreadsheet, FileWarning, ListChecks, Upload } from "lucide-react";
import { Button, Card, ErrorMessage, FileField, KpiCard, PageHeader, StatusBadge, Table, cell, useFeedback } from "../components/ui";
import type { CobroPlan, FacturaPlan, OrdenPlan, PlanImportacion, ResultadoImportacion } from "../types/Importacion";
import { analizarPlanilla, importarPlanilla } from "../services/ImportacionService";
import { getErrorMessage } from "../utils/errors";
import { formatDate, formatMoney, formatNumber } from "../utils/format";
import styles from "./Importar.module.css";

const ACCION = {
  crear: { texto: "Se importa", tono: "success" },
  existe: { texto: "Ya existe", tono: "neutral" },
  error: { texto: "Con errores", tono: "danger" },
} as const;

export default function Importar() {
  const { notify, confirm } = useFeedback();
  const [archivo, setArchivo] = useState<File | null>(null);
  const [plan, setPlan] = useState<PlanImportacion | null>(null);
  const [resultado, setResultado] = useState<ResultadoImportacion | null>(null);
  const [analizando, setAnalizando] = useState(false);
  const [importando, setImportando] = useState(false);
  const [error, setError] = useState("");

  const elegir = (file: File | null) => {
    setArchivo(file);
    setPlan(null);
    setResultado(null);
    setError("");
  };

  const analizar = async () => {
    if (!archivo) return;
    setAnalizando(true);
    setError("");
    try {
      setPlan(await analizarPlanilla(archivo));
    } catch (requestError) {
      setError(getErrorMessage(requestError, "No se pudo leer la planilla."));
    } finally {
      setAnalizando(false);
    }
  };

  const facturasACrear = plan?.cobranza?.facturas.filter((f) => f.accion === "crear").length ?? 0;
  const cobrosACrear = plan?.cobranza?.cobros.filter((c) => c.accion === "crear").length ?? 0;
  const totalACrear = (plan?.resumen.crear ?? 0) + facturasACrear + cobrosACrear;

  const importar = async () => {
    if (!archivo || !plan) return;
    const partes = [
      plan.resumen.crear ? `${plan.resumen.crear} ${plan.resumen.crear === 1 ? "orden" : "órdenes"} con ${plan.resumen.trabajos} trabajos` : "",
      facturasACrear ? `${facturasACrear} ${facturasACrear === 1 ? "factura" : "facturas"}` : "",
      cobrosACrear ? `${cobrosACrear} ${cobrosACrear === 1 ? "orden de pago" : "órdenes de pago"} con sus retenciones` : "",
    ].filter(Boolean);
    const ok = await confirm({
      title: "¿Importar la planilla?",
      message: `Se crean ${partes.join(", ")}. Las órdenes de pago registran como ingreso solo la transferencia. Lo que ya existe o tiene errores no se toca.`,
      confirmLabel: "Importar",
    });
    if (!ok) return;
    setImportando(true);
    setError("");
    try {
      const data = await importarPlanilla(archivo);
      setPlan(data.plan);
      setResultado(data.resultado ?? null);
      const creadas = data.resultado?.creadas.length ?? 0;
      notify({ type: data.resultado?.fallidas.length ? "error" : "success", title: `${creadas} ${creadas === 1 ? "registro importado" : "registros importados"}` });
    } catch (requestError) {
      setError(getErrorMessage(requestError, "No se pudo importar la planilla."));
    } finally {
      setImportando(false);
    }
  };

  return (
    <div className={styles.page}>
      <PageHeader
        breadcrumbs={[{ label: "Comercial" }, { label: "Órdenes de compra", to: "/ordenes-compra" }, { label: "Importar planilla" }]}
        title="Importar planilla"
        description="Cargá órdenes de compra, trabajos, facturas, cobros y retenciones desde la planilla de control. Antes de guardar vas a ver todo lo que se va a crear."
      />

      <Card title={<span><FileSpreadsheet size={18} aria-hidden="true" /> Archivo</span>}>
        <ol className={styles.steps}>
          <li>Elegí la planilla (.xlsx) y tocá «Revisar».</li>
          <li>Revisá cada orden: las fincas y labores tienen que estar cargadas en Configuración.</li>
          <li>Confirmá. No se pisa nada: las órdenes que ya existen se saltean.</li>
        </ol>
        <div className={styles.picker}>
          <FileField label="Planilla de control de OC" file={archivo} onChange={elegir} accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" placeholder="Seleccionar Excel (.xlsx)" />
          <Button icon={<ListChecks size={16} />} onClick={() => void analizar()} loading={analizando} disabled={!archivo || importando}>Revisar</Button>
        </div>
        {error && <ErrorMessage>{error}</ErrorMessage>}
      </Card>

      {resultado && (
        <Card>
          <p className={styles.info}>
            <CheckCircle2 size={16} aria-hidden="true" /> Se importaron {resultado.creadas.length} {resultado.creadas.length === 1 ? "registro" : "registros"}
            {resultado.creadas.length ? `: ${resultado.creadas.join(", ")}` : ""}.{" "}
            <Link to="/ordenes-compra">Órdenes de compra</Link> · <Link to="/trabajos">Trabajos</Link> · <Link to="/cobros">Cobros</Link>
          </p>
          {resultado.fallidas.length > 0 && (
            <ul className={styles.errores}>
              {resultado.fallidas.map((f) => <li key={f.numero}>{f.numero}: {f.motivo}</li>)}
            </ul>
          )}
        </Card>
      )}

      {plan && (
        <>
          <section className={styles.kpis} aria-label="Resumen de la importación">
            <KpiCard label="Órdenes a importar" value={plan.resumen.crear} detail={`${plan.resumen.trabajos} trabajos · ${formatMoney(plan.resumen.total)}`} tone="positive" icon={<Upload size={16} />} />
            {plan.cobranza && <KpiCard label="Facturas y cobros" value={facturasACrear + cobrosACrear} detail={`${facturasACrear} facturas · ${cobrosACrear} órdenes de pago`} tone="positive" icon={<Upload size={16} />} />}
            <KpiCard label="Ya existen" value={plan.resumen.existentes + (plan.cobranza ? [...plan.cobranza.facturas, ...plan.cobranza.cobros].filter((x) => x.accion === "existe").length : 0)} detail="Se saltean, no se modifican" tone="neutral" icon={<CheckCircle2 size={16} />} />
            {(() => {
              const errores = plan.resumen.conError + (plan.cobranza ? [...plan.cobranza.facturas, ...plan.cobranza.cobros].filter((x) => x.accion === "error").length : 0);
              return <KpiCard label="Con errores" value={errores} detail={errores ? "Corregí y volvé a revisar" : "Ninguno"} tone={errores ? "negative" : "neutral"} icon={<FileWarning size={16} />} />;
            })()}
          </section>

          <p className={styles.info}>
            Las órdenes se crean como <strong>Pendientes</strong> con la fecha de la OC en cada trabajo (la planilla no tiene la fecha de cada día ni el equipo).
            {plan.cobranza && <> Las facturas toman sus propios importes; los cobros reparten el bruto entre las facturas en el orden de la planilla y el ingreso es solo la transferencia.</>}
            {plan.hojasNoImportadas.length > 0 && <> No se importan las hojas {plan.hojasNoImportadas.join(", ")} (son de resumen).</>}
          </p>

          {[...plan.avisosGenerales, ...(plan.cobranza?.avisos ?? [])].length > 0 && (
            <ul className={styles.notes}>
              {[...plan.avisosGenerales, ...(plan.cobranza?.avisos ?? [])].map((a) => <li key={a}><AlertTriangle size={14} aria-hidden="true" />{a}</li>)}
            </ul>
          )}

          <Card flush title="Órdenes de compra" subtitle="Tocá una orden para ver sus trabajos y avisos.">
            <ul className={styles.ordenes}>
              {plan.ordenes.map((o) => <FilaOrden key={o.numero} orden={o} />)}
            </ul>
          </Card>

          {plan.cobranza && plan.cobranza.facturas.length > 0 && (
            <Card flush title="Facturas" subtitle="Hoja FACTURAS.">
              <ul className={styles.ordenes}>
                {plan.cobranza.facturas.map((f) => <FilaFactura key={f.numero} factura={f} />)}
              </ul>
            </Card>
          )}

          {plan.cobranza && plan.cobranza.cobros.length > 0 && (
            <Card flush title="Órdenes de pago" subtitle="Hojas COBROS y RETENCIONES.">
              <ul className={styles.ordenes}>
                {plan.cobranza.cobros.map((c) => <FilaCobro key={c.numeroOrdenPago} cobro={c} />)}
              </ul>
            </Card>
          )}

          {!resultado && (
            <div className={styles.actions}>
              <Button variant="secondary" onClick={() => elegir(null)} disabled={importando}>Cancelar</Button>
              <Button icon={<Upload size={16} />} onClick={() => void importar()} loading={importando} disabled={totalACrear === 0}>
                Importar {totalACrear} {totalACrear === 1 ? "registro" : "registros"}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function FilaOrden({ orden: o }: { orden: OrdenPlan }) {
  const accion = ACCION[o.accion];
  return (
    <li className={styles.orden}>
      <details open={o.accion === "error"}>
        <summary>
          <span>
            <span className={styles.num}>{o.numero}</span>
            <span className={styles.sub}>{o.fecha ? formatDate(o.fecha) : "Sin fecha"}</span>
          </span>
          <span>
            {o.finca || "—"}
            <span className={styles.sub}>{o.cliente || "Cliente sin identificar"} · {o.trabajos.length} {o.trabajos.length === 1 ? "labor" : "labores"}</span>
          </span>
          <span className={styles.monto}>{formatMoney(o.total, 2)}</span>
          <span>
            <StatusBadge status={accion.texto} tone={accion.tono} />
            {o.avisos.length > 0 && <span className={styles.sub}>{o.avisos.length} {o.avisos.length === 1 ? "aviso" : "avisos"}</span>}
          </span>
        </summary>
        <div className={styles.cuerpo}>
          {o.errores.length > 0 && <ul className={styles.errores}>{o.errores.map((e) => <li key={e}>{e}</li>)}</ul>}
          {o.avisos.length > 0 && <ul className={styles.avisos}>{o.avisos.map((a) => <li key={a}>{a}</li>)}</ul>}
          <Table
            caption={`Trabajos de ${o.numero}`}
            minWidth={560}
            columns={[{ label: "Finca" }, { label: "Labor" }, { label: "Plantas", align: "right" }, { label: "Precio", align: "right" }, { label: "Total con IVA", align: "right" }]}
          >
            {o.trabajos.map((t) => (
              <tr key={t.fila}>
                <td data-label="Finca">{t.finca}</td>
                <td data-label="Labor">{t.labor}</td>
                <td data-label="Plantas" className={cell.right}>{formatNumber(t.plantas)}</td>
                <td data-label="Precio" className={cell.right}>{formatMoney(t.precioUnitario, 2)}</td>
                <td data-label="Total con IVA" className={cell.right}>{formatMoney(t.total, 2)}</td>
              </tr>
            ))}
          </Table>
          {o.descripcion && <p className={styles.sub}>{o.descripcion}</p>}
        </div>
      </details>
    </li>
  );
}

function Avisos({ errores, avisos }: { errores: string[]; avisos: string[] }) {
  return (
    <>
      {errores.length > 0 && <ul className={styles.errores}>{errores.map((e) => <li key={e}>{e}</li>)}</ul>}
      {avisos.length > 0 && <ul className={styles.avisos}>{avisos.map((a) => <li key={a}>{a}</li>)}</ul>}
    </>
  );
}

function FilaFactura({ factura: f }: { factura: FacturaPlan }) {
  const accion = ACCION[f.accion];
  return (
    <li className={styles.orden}>
      <details open={f.accion === "error"}>
        <summary>
          <span>
            <span className={styles.num}>{f.numero}</span>
            <span className={styles.sub}>{f.fecha ? formatDate(f.fecha) : "Sin fecha"}</span>
          </span>
          <span>
            {f.cliente || "—"}
            <span className={styles.sub}>{f.ocNumero ? `OC ${f.ocNumero}` : "Sin OC vinculada"}</span>
          </span>
          <span className={styles.monto}>{formatMoney(f.total, 2)}</span>
          <span>
            <StatusBadge status={accion.texto} tone={accion.tono} />
            {f.avisos.length > 0 && <span className={styles.sub}>{f.avisos.length} {f.avisos.length === 1 ? "aviso" : "avisos"}</span>}
          </span>
        </summary>
        <div className={styles.cuerpo}>
          <Avisos errores={f.errores} avisos={f.avisos} />
          <p className={styles.sub}>Neto {formatMoney(f.neto, 2)} · IVA {formatMoney(f.iva, 2)} · Total {formatMoney(f.total, 2)}{f.estadoPlanilla ? ` · En la planilla: ${f.estadoPlanilla}` : ""}</p>
        </div>
      </details>
    </li>
  );
}

function FilaCobro({ cobro: c }: { cobro: CobroPlan }) {
  const accion = ACCION[c.accion];
  const retenido = c.retenciones.reduce((s, r) => s + r.importe, 0);
  return (
    <li className={styles.orden}>
      <details open={c.accion === "error"}>
        <summary>
          <span>
            <span className={styles.num}>{c.numeroOrdenPago}</span>
            <span className={styles.sub}>{c.fecha ? formatDate(c.fecha) : "Sin fecha"}</span>
          </span>
          <span>
            {c.cliente || "—"}
            <span className={styles.sub}>Paga {c.facturas.join(" + ")}</span>
          </span>
          <span className={styles.monto}>
            {formatMoney(c.transferencia, 2)}
            <span className={styles.sub}>transferencia</span>
          </span>
          <span>
            <StatusBadge status={accion.texto} tone={accion.tono} />
            {c.avisos.length > 0 && <span className={styles.sub}>{c.avisos.length} {c.avisos.length === 1 ? "aviso" : "avisos"}</span>}
          </span>
        </summary>
        <div className={styles.cuerpo}>
          <Avisos errores={c.errores} avisos={c.avisos} />
          <Table caption={`Detalle de ${c.numeroOrdenPago}`} minWidth={480} columns={[{ label: "Concepto" }, { label: "Detalle" }, { label: "Importe", align: "right" }]}>
            {c.aplicaciones.map((a) => (
              <tr key={`a-${a.factura}`}>
                <td data-label="Concepto">Paga factura</td>
                <td data-label="Detalle" className={cell.mono}>{a.factura}</td>
                <td data-label="Importe" className={cell.right}>{formatMoney(a.importe, 2)}</td>
              </tr>
            ))}
            {c.retenciones.map((r, i) => (
              <tr key={`r-${i}`}>
                <td data-label="Concepto">Retención {r.tipo}</td>
                <td data-label="Detalle" className={r.certificado ? cell.mono : cell.muted}>{[r.certificado && `Cert. ${r.certificado}`, r.factura].filter(Boolean).join(" · ") || "Sin certificado"}</td>
                <td data-label="Importe" className={cell.right}>− {formatMoney(r.importe, 2)}</td>
              </tr>
            ))}
            <tr>
              <td data-label="Concepto"><strong>Transferencia</strong></td>
              <td data-label="Detalle" className={cell.muted}>{c.cuenta || "Sin cuenta"}</td>
              <td data-label="Importe" className={`${cell.right} ${cell.strong}`}>{formatMoney(c.bruto - retenido, 2)}</td>
            </tr>
          </Table>
        </div>
      </details>
    </li>
  );
}
