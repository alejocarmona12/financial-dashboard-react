import { useCallback, useEffect, useState } from "react";
import { PiggyBank, RefreshCw, Sprout, Tractor, TrendingDown, TrendingUp } from "lucide-react";
import { Button, Card, EmptyState, ErrorMessage, KpiCard, PageHeader, Skeleton, Table, cell } from "../components/ui";
import styles from "../components/paneles/Paneles.module.css";
import type { Rentabilidad as Datos, RentabilidadMaquina } from "../types/Rentabilidad";
import { obtenerRentabilidad } from "../services/RentabilidadService";
import { getErrorMessage } from "../utils/errors";
import { formatMoney, formatNumber } from "../utils/format";

const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const anioActual = new Date().getFullYear();
const RANGOS = [
  { id: "este", label: `Este año (${anioActual})`, desde: `${anioActual}-01-01`, hasta: `${anioActual}-12-31` },
  { id: "anterior", label: `Año ${anioActual - 1}`, desde: `${anioActual - 1}-01-01`, hasta: `${anioActual - 1}-12-31` },
] as const;

const pct = (v: number | null) => (v === null ? "—" : `${v.toLocaleString("es-AR", { maximumFractionDigits: 1 })} %`);

export default function Rentabilidad() {
  const [rango, setRango] = useState<{ desde: string; hasta: string }>({ desde: RANGOS[0].desde, hasta: RANGOS[0].hasta });
  const [datos, setDatos] = useState<Datos | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      setDatos(await obtenerRentabilidad(rango.desde, rango.hasta));
    } catch (e) {
      setError(getErrorMessage(e, "No se pudo calcular la rentabilidad."));
    } finally {
      setLoading(false);
    }
  }, [rango]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const t = datos?.totales;
  const conMovimiento = (m: RentabilidadMaquina) => m.ingresos || m.costosDirectos;

  return (
    <div className={styles.page}>
      <PageHeader
        breadcrumbs={[{ label: "Finanzas" }, { label: "Rentabilidad" }]}
        title="Rentabilidad por máquina y finca"
        description="Cuánto deja cada máquina: lo facturado por sus trabajos (sin IVA) menos el pago al equipo, el combustible y los mantenimientos."
      />

      <Card>
        <div className={styles.filtros}>
          {RANGOS.map((r) => (
            <Button key={r.id} size="sm" variant={rango.desde === r.desde && rango.hasta === r.hasta ? "primary" : "secondary"} onClick={() => setRango({ desde: r.desde, hasta: r.hasta })}>{r.label}</Button>
          ))}
          <label>Desde<input type="date" value={rango.desde} onChange={(e) => e.target.value && setRango((p) => ({ ...p, desde: e.target.value }))} /></label>
          <label>Hasta<input type="date" value={rango.hasta} onChange={(e) => e.target.value && setRango((p) => ({ ...p, hasta: e.target.value }))} /></label>
        </div>
      </Card>

      {loading && !datos ? (
        <Card><Skeleton lines={6} label="Calculando…" /></Card>
      ) : error ? (
        <Card>
          <ErrorMessage>{error}</ErrorMessage>
          <Button variant="secondary" icon={<RefreshCw size={16} />} onClick={() => void cargar()}>Reintentar</Button>
        </Card>
      ) : datos && t && (
        <>
          {datos.avisos.length > 0 && <ul className={styles.avisos}>{datos.avisos.map((a) => <li key={a}>{a}</li>)}</ul>}

          <section className={styles.kpis} aria-label="Resumen del período">
            <KpiCard label="Facturado por trabajos" value={formatMoney(t.ingresos)} detail={`${formatNumber(t.plantas)} plantas · sin IVA`} tone="brand" icon={<TrendingUp size={16} />} />
            <KpiCard label="Costos directos" value={formatMoney(t.costosDirectos)} detail={`Equipo ${formatMoney(t.costoPersonal)} · combustible ${formatMoney(t.combustible)} · mant. ${formatMoney(t.mantenimiento)}`} tone="negative" icon={<TrendingDown size={16} />} />
            <KpiCard label="Margen operativo" value={formatMoney(t.margenOperativo)} detail={`${pct(t.margenPorcentaje)} de lo facturado`} tone={t.margenOperativo >= 0 ? "positive" : "negative"} icon={<PiggyBank size={16} />} />
            <KpiCard label="Después de amortizar" value={formatMoney(t.margenOperativo - t.amortizacion)} detail={t.amortizacion ? `Amortización ${formatMoney(t.amortizacion)} (no es salida de dinero)` : "Sin bienes de uso cargados"} tone="info" icon={<Tractor size={16} />} />
          </section>

          <Card flush title="Por máquina" subtitle="Ordenadas por lo facturado en el período.">
            {datos.maquinas.filter(conMovimiento).length === 0 ? (
              <EmptyState icon={<Tractor size={22} />} title="No hay trabajos ni gastos en este período" description="Probá con otro rango de fechas." />
            ) : (
              <Table caption="Rentabilidad por máquina" minWidth={1080} columns={[
                { label: "Máquina" }, { label: "Plantas", align: "right" }, { label: "Facturado", align: "right" }, { label: "Equipo", align: "right" },
                { label: "Combustible", align: "right" }, { label: "Mantenimiento", align: "right" }, { label: "Margen operativo", align: "right" },
                { label: "Margen %", align: "right" }, { label: "Amortización", align: "right" }, { label: "Por planta", align: "right" },
              ]}>
                {datos.maquinas.map((m) => (
                  <tr key={m.maquinaId ?? "sin"}>
                    <td data-label="Máquina"><div className={cell.stack}><span>{m.nombre}</span><small>{[m.codigo, m.tipo, `${m.trabajos} ${m.trabajos === 1 ? "trabajo" : "trabajos"}`].filter(Boolean).join(" · ")}</small></div></td>
                    <td data-label="Plantas" className={cell.right}>{formatNumber(m.plantas)}</td>
                    <td data-label="Facturado" className={cell.right}>{formatMoney(m.ingresos)}</td>
                    <td data-label="Equipo" className={cell.right}>
                      <div className={cell.stack}><span>{formatMoney(m.costoPersonal)}</span>{m.trabajosSinTarifa > 0 && <small className={styles.alerta}>{m.trabajosSinTarifa} sin tarifa</small>}</div>
                    </td>
                    <td data-label="Combustible" className={cell.right}>
                      <div className={cell.stack}><span>{formatMoney(m.combustible)}</span>{m.combustibleEstimado > 0 && <small className={styles.alerta}>{formatMoney(m.combustibleEstimado)} estimado</small>}</div>
                    </td>
                    <td data-label="Mantenimiento" className={cell.right}>{formatMoney(m.mantenimiento)}</td>
                    <td data-label="Margen operativo" className={`${cell.right} ${cell.strong} ${m.margenOperativo < 0 ? styles.negativo : ""}`}>{formatMoney(m.margenOperativo)}</td>
                    <td data-label="Margen %" className={cell.right}>{pct(m.margenPorcentaje)}</td>
                    <td data-label="Amortización" className={cell.right}>{m.amortizacion ? formatMoney(m.amortizacion) : "—"}</td>
                    <td data-label="Por planta" className={cell.right}>
                      {m.ingresoPorPlanta !== null ? <div className={cell.stack}><span>{formatMoney(m.ingresoPorPlanta, 2)}</span><small>costo {formatMoney(m.costoPorPlanta ?? 0, 2)}</small></div> : "—"}
                    </td>
                  </tr>
                ))}
              </Table>
            )}
            {datos.combustibleSinAsignar > 0 && <p className={styles.notaPie}>Combustible sin máquina: {formatMoney(datos.combustibleSinAsignar)} ({formatNumber(datos.litrosSinAsignar)} litros). Se resta del total, no de ninguna máquina.</p>}
          </Card>

          <div className={styles.columnas}>
            <Card flush title="Por finca" subtitle="Facturado menos el pago al equipo (el combustible y el mantenimiento son de la máquina).">
              {datos.fincas.length === 0 ? (
                <EmptyState icon={<Sprout size={22} />} title="Sin trabajos en el período" />
              ) : (
                <Table caption="Rentabilidad por finca" minWidth={620} columns={[{ label: "Finca" }, { label: "Plantas", align: "right" }, { label: "Facturado", align: "right" }, { label: "Equipo", align: "right" }, { label: "Margen directo", align: "right" }]}>
                  {datos.fincas.map((f) => (
                    <tr key={`${f.finca}|${f.cliente}`}>
                      <td data-label="Finca"><div className={cell.stack}><span>{f.finca}</span><small>{[f.cliente, `${f.trabajos} ${f.trabajos === 1 ? "trabajo" : "trabajos"}`].filter(Boolean).join(" · ")}</small></div></td>
                      <td data-label="Plantas" className={cell.right}>{formatNumber(f.plantas)}</td>
                      <td data-label="Facturado" className={cell.right}>{formatMoney(f.ingresos)}</td>
                      <td data-label="Equipo" className={cell.right}>{formatMoney(f.costoPersonal)}</td>
                      <td data-label="Margen directo" className={`${cell.right} ${cell.strong}`}>{formatMoney(f.margenDirecto)}</td>
                    </tr>
                  ))}
                </Table>
              )}
            </Card>
            <Card flush title="Mes a mes" subtitle="Todas las máquinas juntas.">
              {datos.mensual.length === 0 ? (
                <EmptyState icon={<TrendingUp size={22} />} title="Sin movimientos en el período" />
              ) : (
                <Table caption="Evolución mensual" minWidth={420} columns={[{ label: "Mes" }, { label: "Facturado", align: "right" }, { label: "Costos", align: "right" }, { label: "Margen", align: "right" }]}>
                  {datos.mensual.map((x) => (
                    <tr key={x.periodo}>
                      <td data-label="Mes">{MESES[Number(x.periodo.slice(5, 7)) - 1]} {x.periodo.slice(0, 4)}</td>
                      <td data-label="Facturado" className={cell.right}>{formatMoney(x.ingresos)}</td>
                      <td data-label="Costos" className={cell.right}>{formatMoney(x.costos)}</td>
                      <td data-label="Margen" className={`${cell.right} ${cell.strong} ${x.margen < 0 ? styles.negativo : ""}`}>{formatMoney(x.margen)}</td>
                    </tr>
                  ))}
                </Table>
              )}
            </Card>
          </div>

          <Card title="Qué se cuenta y qué no">
            <ul className={styles.pendientes}>
              <li><span>Facturado: el neto sin IVA de los trabajos cargados en «Trabajos máquinas», según su fecha.</span></li>
              <li><span>Equipo: plantas × pago por planta de la labor, por cada integrante.</span></li>
              <li><span>Combustible y mantenimiento: lo registrado en esas secciones para cada máquina.</span></li>
              <li><span>Las compras (registro fiscal de facturas) no se suman, para no contar dos veces el mismo gasto.</span></li>
              <li><span>No incluye sueldos fijos, impuestos ni gastos generales: es el margen de la operación de cada máquina.</span></li>
            </ul>
          </Card>
        </>
      )}
    </div>
  );
}
