import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Landmark, RefreshCw, Scale, Settings2, ShoppingCart, Receipt } from "lucide-react";
import { Button, Card, ErrorMessage, KpiCard, Skeleton, Table, cell } from "../ui";
import ModalSaldosIniciales from "./ModalSaldosIniciales";
import styles from "./Impuestos.module.css";
import type { MesIva, PosicionIva } from "../../types/Impuestos";
import { obtenerPosicionIva } from "../../services/ImpuestoService";
import { getErrorMessage } from "../../utils/errors";
import { formatMoney } from "../../utils/format";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const nombreMes = (p: string) => `${MESES[Number(p.slice(5, 7)) - 1]} ${p.slice(0, 4)}`;
const tieneDatos = (m: MesIva) => m.fuenteDebito !== "sin datos" || m.comprobantesCompra > 0 || m.retencionesIva > 0;

/** Resultado del mes: a pagar, o saldo a favor (técnico + libre disponibilidad). */
const Resultado = ({ m }: { m: MesIva }) =>
  m.aPagar > 0 ? <span className={styles.pagar}>A pagar {formatMoney(m.aPagar, 2)}</span>
  : m.saldoTecnicoSiguiente + m.saldoLibreSiguiente > 0 ? <span className={styles.favor}>A favor {formatMoney(m.saldoTecnicoSiguiente + m.saldoLibreSiguiente, 2)}</span>
  : <span className={styles.muted}>Sin saldo</span>;

export default function IvaPanel({ anio, editar }: { anio: number; editar: boolean }) {
  const navigate = useNavigate();
  const [datos, setDatos] = useState<PosicionIva | null>(null);
  const [seleccion, setSeleccion] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modal, setModal] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const d = await obtenerPosicionIva(anio);
      setDatos(d);
      const conDatos = d.meses.filter(tieneDatos);
      setSeleccion((actual) => (d.meses.some((m) => m.periodo === actual) ? actual : conDatos.at(-1)?.periodo ?? `${anio}-01`));
    } catch (e) {
      setError(getErrorMessage(e, "No se pudo calcular la posición de IVA."));
    } finally {
      setLoading(false);
    }
  }, [anio]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const mes = useMemo(() => datos?.meses.find((m) => m.periodo === seleccion), [datos, seleccion]);
  return (
    <>
      {editar && (
        <div className={styles.barra}>
          <Button variant="secondary" size="sm" icon={<Settings2 size={16} />} onClick={() => setModal(true)}>Saldos iniciales y alícuota IIBB</Button>
        </div>
      )}

      {loading && !datos ? (
        <Card><Skeleton lines={6} label="Calculando…" /></Card>
      ) : error ? (
        <Card>
          <ErrorMessage>{error}</ErrorMessage>
          <Button variant="secondary" icon={<RefreshCw size={16} />} onClick={() => void cargar()}>Reintentar</Button>
        </Card>
      ) : datos && (
        <>
          {datos.avisos.length > 0 && <ul className={styles.avisos}>{datos.avisos.map((a) => <li key={a}>{a}</li>)}</ul>}

          {mes && (
            <section className={styles.kpis} aria-label={`Resumen de ${nombreMes(mes.periodo)}`}>
              <KpiCard label={`Débito · ${nombreMes(mes.periodo)}`} value={formatMoney(mes.debitoFiscal)} detail={mes.fuenteDebito === "facturas" ? "Provisorio: desde facturas del sistema" : `${mes.comprobantesVenta} ${mes.comprobantesVenta === 1 ? "comprobante emitido" : "comprobantes emitidos"}`} tone="warning" icon={<Receipt size={16} />} />
              <KpiCard label="Crédito fiscal" value={formatMoney(mes.creditoFiscal)} detail={`${mes.comprobantesCompra} ${mes.comprobantesCompra === 1 ? "compra" : "compras"}`} tone="positive" icon={<ShoppingCart size={16} />} />
              <KpiCard label="Retenciones y percepciones IVA" value={formatMoney(mes.retencionesIva + mes.percepcionesIva)} detail={`Ret. ${formatMoney(mes.retencionesIva)} · Perc. ${formatMoney(mes.percepcionesIva)}`} tone="info" icon={<Scale size={16} />} />
              <KpiCard
                label="Resultado del mes"
                value={mes.aPagar > 0 ? formatMoney(mes.aPagar) : formatMoney(mes.saldoTecnicoSiguiente + mes.saldoLibreSiguiente)}
                detail={mes.aPagar > 0 ? "Saldo a pagar estimado" : "Saldo a favor que pasa al mes siguiente"}
                tone={mes.aPagar > 0 ? "negative" : "positive"}
                icon={<Landmark size={16} />}
              />
            </section>
          )}

          <Card flush title={`IVA ${anio}`} subtitle={`Arrastre de saldos desde ${nombreMes(datos.periodoInicio)}. Tocá un mes para ver el detalle.`}>
            <Table
              caption={`Posición de IVA ${anio}`}
              minWidth={900}
              columns={[{ label: "Mes" }, { label: "Débito", align: "right" }, { label: "Crédito", align: "right" }, { label: "Impuesto determinado", align: "right" }, { label: "Ret. y percep.", align: "right" }, { label: "Resultado", align: "right" }]}
            >
              {datos.meses.map((m) => (
                <tr key={m.periodo} className={m.periodo === seleccion ? styles.seleccionado : undefined}>
                  <td data-label="Mes">
                    <span>
                      <button type="button" className={styles.mes} aria-pressed={m.periodo === seleccion} onClick={() => setSeleccion(m.periodo)}>
                        {MESES[Number(m.periodo.slice(5, 7)) - 1]}
                      </button>
                      {m.fuenteDebito === "facturas" && <span className={styles.provisorio} title="Débito tomado de las facturas del sistema">provisorio</span>}
                    </span>
                  </td>
                  <td data-label="Débito" className={cell.right}>{tieneDatos(m) ? formatMoney(m.debitoFiscal, 2) : "—"}</td>
                  <td data-label="Crédito" className={cell.right}>{tieneDatos(m) ? formatMoney(m.creditoFiscal, 2) : "—"}</td>
                  <td data-label="Impuesto determinado" className={cell.right}>
                    {m.impuestoDeterminado > 0 ? formatMoney(m.impuestoDeterminado, 2) : m.saldoTecnicoSiguiente > 0 ? <span className={styles.muted}>Técnico a favor {formatMoney(m.saldoTecnicoSiguiente, 2)}</span> : "—"}
                  </td>
                  <td data-label="Ret. y percep." className={cell.right}>{m.retencionesIva + m.percepcionesIva ? formatMoney(m.retencionesIva + m.percepcionesIva, 2) : "—"}</td>
                  <td data-label="Resultado" className={cell.right}>{tieneDatos(m) || m.saldoTecnicoAnterior || m.saldoLibreAnterior ? <Resultado m={m} /> : "—"}</td>
                </tr>
              ))}
              <tr>
                <td data-label="Mes" className={cell.strong}>Total del año</td>
                <td data-label="Débito" className={`${cell.right} ${cell.strong}`}>{formatMoney(datos.totales.debitoFiscal, 2)}</td>
                <td data-label="Crédito" className={`${cell.right} ${cell.strong}`}>{formatMoney(datos.totales.creditoFiscal, 2)}</td>
                <td data-label="Impuesto determinado" />
                <td data-label="Ret. y percep." className={`${cell.right} ${cell.strong}`}>{formatMoney(datos.totales.retencionesIva + datos.totales.percepcionesIva, 2)}</td>
                <td data-label="Resultado" className={`${cell.right} ${cell.strong}`}>A pagar en el año {formatMoney(datos.totales.aPagar, 2)}</td>
              </tr>
            </Table>
          </Card>

          {mes && (
            <div className={styles.detalle}>
              <Card title={`Cálculo de ${nombreMes(mes.periodo)}`} subtitle="Mismo orden que la declaración jurada (F.2002).">
                <ul className={styles.pasos}>
                  <li><span>Débito fiscal (ventas)</span><span>{formatMoney(mes.debitoFiscal, 2)}</span></li>
                  <li><span>− Crédito fiscal (compras A)</span><span>{formatMoney(mes.creditoFiscal, 2)}</span></li>
                  <li><span>− Saldo técnico a favor del mes anterior</span><span>{formatMoney(mes.saldoTecnicoAnterior, 2)}</span></li>
                  <li className={styles.total}><span>Impuesto determinado</span><span>{formatMoney(mes.impuestoDeterminado, 2)}</span></li>
                  <li><span>− Retenciones de IVA sufridas</span><span>{formatMoney(mes.retencionesIva, 2)}</span></li>
                  <li><span>− Percepciones de IVA (compras)</span><span>{formatMoney(mes.percepcionesIva, 2)}</span></li>
                  <li><span>− Libre disponibilidad del mes anterior</span><span>{formatMoney(mes.saldoLibreAnterior, 2)}</span></li>
                  <li className={styles.total}><span>Saldo a pagar</span><span>{formatMoney(mes.aPagar, 2)}</span></li>
                  <li><span>Saldo técnico que pasa al mes siguiente</span><span>{formatMoney(mes.saldoTecnicoSiguiente, 2)}</span></li>
                  <li><span>Libre disponibilidad que pasa al mes siguiente</span><span>{formatMoney(mes.saldoLibreSiguiente, 2)}</span></li>
                </ul>
                {mes.percepcionesSinClasificar > 0.009 && <p className={styles.nota}>Hay {formatMoney(mes.percepcionesSinClasificar, 2)} de percepciones sin clasificar que no se descontaron. <Button variant="ghost" size="sm" onClick={() => navigate("/compras")}>Ir a Compras</Button></p>}
              </Card>
              <Card title="Ingresos Brutos, SUSS y Ganancias" subtitle={`${nombreMes(mes.periodo)} · informativo`}>
                <ul className={styles.pasos}>
                  <li><span>Base imponible IIBB (ventas netas)</span><span>{formatMoney(mes.iibbBase, 2)}</span></li>
                  <li><span>Impuesto IIBB estimado</span><span>{mes.iibbImpuesto === null ? "Falta la alícuota" : formatMoney(mes.iibbImpuesto, 2)}</span></li>
                  <li><span>− Retenciones IIBB sufridas{mes.retencionesIibbBanco > 0 && <small>Incluye {formatMoney(mes.retencionesIibbBanco, 2)} del banco</small>}</span><span>{formatMoney(mes.retencionesIibb, 2)}</span></li>
                  <li><span>− Percepciones IIBB (compras)</span><span>{formatMoney(mes.percepcionesIibb, 2)}</span></li>
                  {mes.iibbImpuesto !== null && (
                    <li className={styles.total}><span>IIBB a pagar estimado</span><span>{formatMoney(Math.max(0, mes.iibbImpuesto - mes.retencionesIibb - mes.percepcionesIibb), 2)}</span></li>
                  )}
                  <li><span>Retenciones de SUSS sufridas</span><span>{formatMoney(mes.retencionesSuss, 2)}</span></li>
                  <li><span>Retenciones de Ganancias sufridas</span><span>{formatMoney(mes.retencionesGanancias, 2)}</span></li>
                </ul>
                <p className={styles.nota}>El IIBB se estima sobre las ventas netas del mes, sin arrastre de saldos ni deducciones especiales. Las retenciones de Ganancias se usan en la etapa siguiente.</p>
              </Card>
            </div>
          )}
        </>
      )}

      <ModalSaldosIniciales open={modal} configuracion={datos?.configuracion ?? null} onClose={() => setModal(false)} onSaved={() => { setModal(false); void cargar(); }} />
    </>
  );
}
