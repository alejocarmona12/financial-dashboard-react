import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Fuel, Landmark, RefreshCw, Upload, Wallet } from "lucide-react";
import { Button, Card, EmptyState, ErrorMessage, KpiCard, PageHeader, Skeleton, Table, cell, useFeedback } from "../components/ui";
import SelectorAnio from "../components/compartidos/SelectorAnio";
import ModalImportarBanco from "../components/banco/ModalImportarBanco";
import PagosYFacturas from "../components/banco/PagosYFacturas";
import GastosPorDestino from "../components/banco/GastosPorDestino";
import panel from "../components/paneles/Paneles.module.css";
import styles from "../components/banco/Banco.module.css";
import { ETIQUETA_CATEGORIA, type CategoriaMovimiento, type MovimientoBancario, type ResumenBanco } from "../types/Banco";
import { crearCargasDesdeBanco, listarMovimientosBanco, obtenerResumenBanco } from "../services/BancoService";
import { useAnioTrabajo } from "../utils/anioTrabajo";
import { puedeEditar } from "../utils/permisos";
import { getErrorMessage } from "../utils/errors";
import { formatDate, formatMoney, formatNumber } from "../utils/format";

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const nombreMes = (p: string) => `${MESES[Number(p.slice(5, 7)) - 1]} ${p.slice(0, 4)}`;
// Columnas del cuadro mensual (importe en positivo).
const COLUMNAS: Array<{ categoria: CategoriaMovimiento; label: string }> = [
  { categoria: "cobro", label: "Cobros" },
  { categoria: "impuestoCheque", label: "Imp. al cheque" },
  { categoria: "retencionIibb", label: "Ret. IIBB" },
  { categoria: "impuestoAfip", label: "AFIP/ARCA" },
  { categoria: "sueldos", label: "Sueldos" },
  { categoria: "combustible", label: "Combustible" },
];

export default function Banco() {
  const editar = puedeEditar("banco");
  const { notify } = useFeedback();
  const [anio, setAnio] = useAnioTrabajo();
  // Cambia cuando se editan las palabras de las transferencias: recalcula "Pagos y facturas".
  const [version, setVersion] = useState(0);
  const [resumen, setResumen] = useState<ResumenBanco | null>(null);
  const [movimientos, setMovimientos] = useState<MovimientoBancario[]>([]);
  const [filtros, setFiltros] = useState<{ mes: number; categoria: CategoriaMovimiento | "" }>({ mes: 0, categoria: "" });
  const [elegidos, setElegidos] = useState<Set<string>>(new Set());
  const [creando, setCreando] = useState(false);
  const [modal, setModal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const [r, m] = await Promise.all([obtenerResumenBanco(anio), listarMovimientosBanco(anio, filtros)]);
      setResumen(r);
      setMovimientos(m);
      setElegidos(new Set(r.combustiblePendiente.filter((p) => p.propuesta).map((p) => p.movimientoId)));
    } catch (e) {
      setError(getErrorMessage(e, "No se pudo cargar el banco."));
    } finally {
      setLoading(false);
    }
  }, [anio, filtros]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const total = useCallback((categoria: CategoriaMovimiento, subtipo?: string) => Math.abs((resumen?.porMes ?? []).filter((r) => r.categoria === categoria && (subtipo === undefined || r.subtipo === subtipo)).reduce((s, r) => s + r.importe, 0)), [resumen]);
  const mensual = useMemo(() => {
    const meses = [...new Set((resumen?.porMes ?? []).map((r) => r.mes))].sort();
    return meses.map((mes) => ({ mes, valores: COLUMNAS.map((c) => Math.abs((resumen?.porMes ?? []).filter((r) => r.mes === mes && r.categoria === c.categoria).reduce((s, r) => s + r.importe, 0))) }));
  }, [resumen]);

  const crearCargas = async () => {
    try {
      setCreando(true);
      const r = await crearCargasDesdeBanco([...elegidos]);
      notify({ type: "success", title: `${r.creadas} cargas de combustible creadas`, message: `De ${r.pagos} pagos del banco. Los litros son aproximados: corregilos con la factura.` });
      await cargar();
    } catch (e) {
      notify({ type: "error", title: "No se pudieron crear las cargas", message: getErrorMessage(e, "Intentá de nuevo.") });
    } finally {
      setCreando(false);
    }
  };

  const alternar = (id: string) => setElegidos((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });

  const sinDatos = resumen && resumen.cantidad === 0;

  return (
    <div className={panel.page}>
      <PageHeader
        breadcrumbs={[{ label: "Finanzas" }, { label: "Banco" }]}
        title="Banco"
        description="Movimientos de la cuenta, tomados del resumen del banco: impuesto al cheque, retenciones de IIBB, cobros y pagos."
        actions={editar ? <Button icon={<Upload size={16} />} onClick={() => setModal(true)}>Importar resumen</Button> : undefined}
      />

      <SelectorAnio anio={anio} onChange={setAnio} ayuda={resumen?.desde && resumen.hasta ? `Movimientos del ${formatDate(resumen.desde)} al ${formatDate(resumen.hasta)}` : undefined} />

      {loading && !resumen ? (
        <Card><Skeleton lines={6} label="Cargando movimientos…" /></Card>
      ) : error ? (
        <Card>
          <ErrorMessage>{error}</ErrorMessage>
          <Button variant="secondary" icon={<RefreshCw size={16} />} onClick={() => void cargar()}>Reintentar</Button>
        </Card>
      ) : sinDatos ? (
        <Card>
          <EmptyState
            icon={<Landmark size={22} />}
            title={`Todavía no hay movimientos de ${anio}`}
            description="Importá el resumen del Banco Macro en PDF. Con eso se calcula solo el impuesto al cheque para Ganancias, se suman las retenciones de IIBB del banco y se controlan los cobros y el combustible."
            action={editar ? <Button icon={<Upload size={16} />} onClick={() => setModal(true)}>Importar resumen</Button> : undefined}
          />
        </Card>
      ) : resumen && (
        <>
          {resumen.mesesFaltantes.length > 0 && (
            <ul className={panel.avisos}>
              <li className={panel.alerta}>Faltan los movimientos de {resumen.mesesFaltantes.map(nombreMes).join(", ")}: importá esos resúmenes para que el impuesto al cheque esté completo.</li>
            </ul>
          )}

          <section className={panel.kpis} aria-label="Totales del año">
            <KpiCard label="Impuesto al cheque" value={formatMoney(total("impuestoCheque"))} detail={`Débitos ${formatMoney(total("impuestoCheque", "debito"))} · Créditos ${formatMoney(total("impuestoCheque", "credito"))}`} icon={<Landmark size={18} />} to="/impuestos" />
            <KpiCard label="Retenciones IIBB del banco" value={formatMoney(total("retencionIibb"))} detail="Pago a cuenta de Ingresos Brutos" icon={<Landmark size={18} />} to="/impuestos" />
            <KpiCard label="Cobros recibidos" value={formatMoney(total("cobro"))} detail={resumen.cobrosSinOrden.length ? `${resumen.cobrosSinOrden.length} sin orden de pago` : "Todos con orden de pago"} icon={<Wallet size={18} />} tone={resumen.cobrosSinOrden.length ? "warning" : "neutral"} />
            <KpiCard label="Combustible pagado" value={formatMoney(total("combustible"))} detail={resumen.combustiblePendiente.length ? `${resumen.combustiblePendiente.length} pagos sin carga` : "Todo cargado"} icon={<Fuel size={18} />} tone={resumen.combustiblePendiente.length ? "warning" : "neutral"} />
          </section>

          <div className={panel.columnas}>
            <Card flush title="Cobros sin orden de pago" subtitle="Transferencias de clientes que no coinciden con ningún cobro cargado">
              {resumen.cobrosSinOrden.length === 0 ? (
                <div className={panel.padded}><p className={panel.ok}>Todas las transferencias recibidas tienen su orden de pago.</p></div>
              ) : (
                <Table caption="Cobros sin orden de pago" minWidth={420} columns={[{ label: "Fecha" }, { label: "De" }, { label: "Importe", align: "right" }]}>
                  {resumen.cobrosSinOrden.map((c) => (
                    <tr key={c._id}>
                      <td data-label="Fecha">{formatDate(c.fecha)}</td>
                      <td data-label="De" className={styles.concepto}>{c.contraparte || c.concepto}<small>{c.contraparte ? c.concepto : ""}</small></td>
                      <td data-label="Importe" className={cell.right}>{formatMoney(c.importe, 2)}</td>
                    </tr>
                  ))}
                </Table>
              )}
            </Card>

            <Card flush title="Combustible sin cargar" subtitle="Pagos a estaciones que todavía no están en Combustible">
              {resumen.combustiblePendiente.length === 0 ? (
                <div className={panel.padded}><p className={panel.ok}>Todos los pagos de combustible tienen su carga.</p></div>
              ) : (
                <>
                  <Table caption="Pagos de combustible sin carga" minWidth={480} columns={[{ label: "" }, { label: "Fecha" }, { label: "Estación y reparto" }, { label: "Importe", align: "right" }]}>
                    {resumen.combustiblePendiente.map((p) => (
                      <tr key={p.movimientoId}>
                        <td data-label="Cargar">{editar && p.propuesta && <input type="checkbox" className={styles.check} checked={elegidos.has(p.movimientoId)} onChange={() => alternar(p.movimientoId)} aria-label={`Cargar el pago del ${formatDate(p.fecha)}`} />}</td>
                        <td data-label="Fecha">{formatDate(p.fecha)}</td>
                        <td data-label="Estación y reparto">
                          {p.propuesta ? (
                            <ul className={styles.reparto}>
                              {p.propuesta.cargas.map((c, i) => <li key={i}>{c.equipo} <small>· {formatNumber(c.litros, 1)} l a {formatMoney(p.propuesta!.precioLitro)}</small></li>)}
                            </ul>
                          ) : (
                            <span className={styles.concepto}>{p.concepto}<small>Sin regla de reparto: cargalo a mano en Combustible.</small></span>
                          )}
                        </td>
                        <td data-label="Importe" className={cell.right}>{formatMoney(p.importe, 2)}</td>
                      </tr>
                    ))}
                  </Table>
                  {editar && (
                    <div className={styles.acciones}>
                      <span className={styles.nota}>Operador "Sin dato" y litros aproximados (importe ÷ precio de referencia).</span>
                      <Button size="sm" icon={<Fuel size={16} />} loading={creando} disabled={!elegidos.size} onClick={() => void crearCargas()}>Crear cargas ({elegidos.size})</Button>
                    </div>
                  )}
                </>
              )}
            </Card>
          </div>

          <PagosYFacturas anio={anio} key={`pf-${version}`} />
          <GastosPorDestino anio={anio} editar={editar} onCambio={() => setVersion((v) => v + 1)} />

          <Card flush title="Mes por mes">
            <Table caption="Totales por mes" minWidth={760} columns={[{ label: "Mes" }, ...COLUMNAS.map((c) => ({ label: c.label, align: "right" as const }))]}>
              {mensual.map((m) => (
                <tr key={m.mes}>
                  <td data-label="Mes">{nombreMes(m.mes)}</td>
                  {m.valores.map((v, i) => <td key={COLUMNAS[i].categoria} data-label={COLUMNAS[i].label} className={cell.right}>{v ? formatMoney(v) : "—"}</td>)}
                </tr>
              ))}
            </Table>
          </Card>

          <Card flush title="Movimientos" subtitle={`${movimientos.length} movimientos${movimientos.length >= 2000 ? " (se muestran los primeros 2000)" : ""}`}>
            <div className={`${panel.filtros} ${panel.padded}`}>
              <label>Mes
                <select value={filtros.mes} onChange={(e) => setFiltros((f) => ({ ...f, mes: Number(e.target.value) }))}>
                  <option value={0}>Todo el año</option>
                  {MESES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
                </select>
              </label>
              <label>Tipo
                <select value={filtros.categoria} onChange={(e) => setFiltros((f) => ({ ...f, categoria: e.target.value as CategoriaMovimiento | "" }))}>
                  <option value="">Todos</option>
                  {(Object.keys(ETIQUETA_CATEGORIA) as CategoriaMovimiento[]).map((c) => <option key={c} value={c}>{ETIQUETA_CATEGORIA[c]}</option>)}
                </select>
              </label>
            </div>
            {movimientos.length === 0 ? (
              <div className={panel.padded}><p className={panel.ok}>No hay movimientos con estos filtros.</p></div>
            ) : (
              <Table caption="Movimientos del banco" minWidth={640} columns={[{ label: "Fecha" }, { label: "Concepto" }, { label: "Tipo" }, { label: "Importe", align: "right" }]}>
                {movimientos.map((m) => (
                  <tr key={m._id}>
                    <td data-label="Fecha">{formatDate(m.fecha)}</td>
                    <td data-label="Concepto" className={styles.concepto}>{m.concepto}<small>Ref. {m.referencia}{m.cobroId ? " · con orden de pago" : ""}</small></td>
                    <td data-label="Tipo">{ETIQUETA_CATEGORIA[m.categoria]}{m.categoria === "cobro" && !m.cobroId && <AlertTriangle size={14} className={styles.negativo} aria-label=" sin orden de pago" />}</td>
                    <td data-label="Importe" className={`${cell.right} ${m.importe < 0 ? styles.negativo : styles.positivo}`}>{formatMoney(m.importe, 2)}</td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
        </>
      )}

      <ModalImportarBanco open={modal} onClose={() => setModal(false)} onImportado={() => void cargar()} />
    </div>
  );
}
