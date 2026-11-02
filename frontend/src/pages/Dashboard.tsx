import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  CircleDollarSign,
  ClipboardList,
  Clock,
  FileText,
  Fuel,
  Landmark,
  LineChart,
  Wallet,
  PiggyBank,
  ReceiptText,
  RefreshCw,
  Scale,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { obtenerCajaBanco, obtenerResumenDashboard, obtenerResumenFiscal, type AttentionItem, type CajaBanco, type DashboardSummary, type ResumenFiscal, type TipoCaja } from "../services/DashboardService";
import { Button, Card, EmptyState, ErrorMessage, KpiCard, PageHeader, Skeleton, StatusBadge, Tabs } from "../components/ui";
import SelectorAnio from "../components/compartidos/SelectorAnio";
import { useAnioTrabajo } from "../utils/anioTrabajo";
import { formatDate, formatLiters, formatMoney } from "../utils/format";
import styles from "./Dashboard.module.css";

const MONTHS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const SHORT_MONTHS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const FUEL_LABELS: Record<string, string> = { tractor: "Tractores", maquina: "Máquinas", camioneta: "Camionetas" };
const ORIGIN: Record<string, { label: string; tone: "success" | "info" | "neutral" }> = {
  cobro: { label: "Cobro acreditado", tone: "success" },
  orden: { label: "Orden cobrada", tone: "success" },
  combustible: { label: "Combustible", tone: "info" },
  manual: { label: "Manual", tone: "neutral" },
};
const ATTENTION_PREVIEW = 6;

const periodLabel = (month: string, year: number) =>
  month === "year" ? `el año ${year}` : `${MONTHS[Number(month)].toLowerCase()} ${year}`;

const pct = (v: number | null) => (v === null ? "" : ` · ${v.toLocaleString("es-AR", { maximumFractionDigits: 1 })} %`);

export default function Dashboard() {
  // Año compartido con el resto del sistema; dentro del año se puede elegir un mes.
  const [year, setYear] = useAnioTrabajo();
  const [month, setMonth] = useState("year");
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [fiscal, setFiscal] = useState<ResumenFiscal | null>(null);
  const [caja, setCaja] = useState<CajaBanco | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    const mes = month === "year" ? undefined : Number(month) + 1;
    // La caja del banco es un agregado: si falla, el resto del Centro de Control se muestra igual.
    Promise.all([obtenerResumenDashboard(month, year), obtenerResumenFiscal(year, mes), obtenerCajaBanco(year, mes).catch(() => null)])
      .then(([response, resumen, cajaBanco]) => {
        if (!active) return;
        setData(response);
        setFiscal(resumen);
        setCaja(cajaBanco);
        setUpdatedAt(new Date());
      })
      .catch(() => {
        if (active) setError("No se pudo cargar el Centro de Control. Revisá tu conexión e intentá de nuevo.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [month, year, reload]);

  const retry = useCallback(() => setReload((value) => value + 1), []);
  const label = periodLabel(month, year);

  return (
    <div className={styles.page}>
      <PageHeader
        breadcrumbs={[{ label: "Inicio" }, { label: "Centro de Control" }]}
        title="Centro de Control"
        description={
          <>
            Resumen financiero y operativo de Ledesma · Poda y Servicios
            {updatedAt && <span className={styles.updated}> · Actualizado {updatedAt.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })}</span>}
          </>
        }
      />
      <SelectorAnio anio={year} onChange={(a) => { setYear(a); setMonth("year"); }}>
        <label>
          Período
          <select value={month} onChange={(event) => setMonth(event.target.value)}>
            <option value="year">Todo {year}</option>
            {MONTHS.map((name, index) => <option key={name} value={index}>{name} {year}</option>)}
          </select>
        </label>
      </SelectorAnio>

      {loading && !data ? (
        <LoadingState />
      ) : error ? (
        <div className={styles.stack}>
          <ErrorMessage>{error}</ErrorMessage>
          <div><Button variant="secondary" icon={<RefreshCw size={16} />} onClick={retry}>Reintentar</Button></div>
        </div>
      ) : data && !data.hasData && !fiscal?.hayDatos ? (
        <WelcomeState />
      ) : data ? (
        <div className={`${styles.stack} ${loading ? styles.refreshing : ""}`} aria-busy={loading}>
          {fiscal && <FacturadoPanel fiscal={fiscal} label={label} />}

          <CajaPanel data={data} caja={caja} label={label} mes={month === "year" ? null : Number(month) + 1} />

          <div className={styles.row}>
            <IncomeChart data={data} fiscal={fiscal} caja={caja} year={year} />
            <CommercialCycle cycle={data.cycle} />
          </div>

          <div className={styles.row}>
            <AttentionPanel items={[
              ...(fiscal?.avisos ?? []).map((a): AttentionItem => ({ tipo: "impuestos", id: a.id, titulo: a.id === "iva-mes" ? `${a.titulo}: ${formatMoney(fiscal?.iva.aPagar ?? 0)}` : a.titulo, detalle: a.detalle, ruta: a.ruta, prioridad: a.prioridad })),
              ...data.attention,
            ]} />
            <FuelPanel fuel={data.fuel} label={label} />
          </div>

          <RecentActivity items={data.recentActivity} />
        </div>
      ) : null}
    </div>
  );
}

function FacturadoPanel({ fiscal, label }: { fiscal: ResumenFiscal; label: string }) {
  const g = fiscal.ganancias;
  const r = fiscal.rentabilidad;
  return (
    <>
      <h2 className={styles.sectionTitle}>Facturado <small>Según ARCA, sin IVA · {label}</small></h2>
      <section className={styles.kpis} aria-label="Facturado según ARCA">
        <KpiCard label="Ventas" value={formatMoney(fiscal.ventas.neto)} detail={`${fiscal.ventas.cantidad} comprobantes emitidos`} tone="positive" icon={<ReceiptText size={16} />} to="/compras" />
        <KpiCard label="Compras y gastos" value={formatMoney(fiscal.compras.gasto)} detail={`${fiscal.compras.cantidad} comprobantes recibidos`} tone="negative" icon={<ShoppingCart size={16} />} to="/compras" />
        <KpiCard label="Resultado facturado" value={formatMoney(fiscal.resultadoFacturado)} detail="Ventas menos compras (antes de sueldos e impuestos)" tone="brand" valueTone={fiscal.resultadoFacturado > 0 ? "positive" : fiscal.resultadoFacturado < 0 ? "negative" : undefined} icon={<LineChart size={16} />} />
        <KpiCard
          label={`IVA · ${fiscal.iva.etiqueta}`}
          value={fiscal.iva.aPagar > 0 ? formatMoney(fiscal.iva.aPagar) : formatMoney(fiscal.iva.aFavorAlCierre)}
          detail={fiscal.iva.aPagar > 0 ? `A pagar estimado${fiscal.iva.provisorio ? " · provisorio" : ""}` : "Saldo a favor"}
          tone={fiscal.iva.aPagar > 0 ? "warning" : "positive"}
          icon={<Landmark size={16} />}
          to="/impuestos"
        />
        <KpiCard
          label={`Ganancias ${fiscal.anio}`}
          value={g.faltanDatos ? "Faltan datos" : formatMoney(Math.abs(g.saldo ?? 0))}
          detail={g.faltanDatos ? `Ganancia neta a la fecha ${formatMoney(g.gananciaNeta)}` : (g.saldo ?? 0) > 0 ? `A pagar · impuesto ${formatMoney(g.impuesto ?? 0)}` : "A favor"}
          tone={g.faltanDatos ? "neutral" : (g.saldo ?? 0) > 0 ? "negative" : "positive"}
          icon={<Scale size={16} />}
          to="/impuestos?ver=ganancias"
        />
        <KpiCard
          label="Rentabilidad de máquinas"
          value={r.ingresos ? formatMoney(r.margen) : "Sin trabajos"}
          detail={r.ingresos ? `Margen operativo${pct(r.margenPorcentaje)}${r.mejor ? ` · mejor: ${r.mejor.nombre}` : ""}${r.peor ? ` · menor: ${r.peor.nombre}` : ""}` : "Cargá los trabajos para ver cuánto deja cada máquina"}
          tone="info"
          icon={<PiggyBank size={16} />}
          to="/rentabilidad"
        />
      </section>
    </>
  );
}

function LoadingState() {
  return (
    <div className={styles.stack} aria-label="Cargando indicadores">
      <div className={styles.kpis}>
        {Array.from({ length: 4 }, (_, index) => <Card key={index}><Skeleton lines={3} /></Card>)}
      </div>
      <div className={styles.row}>
        <Card className={styles.wide}><Skeleton lines={6} /></Card>
        <Card className={styles.narrow}><Skeleton lines={6} /></Card>
      </div>
    </div>
  );
}

function WelcomeState() {
  return (
    <Card>
      <EmptyState
        icon={<ClipboardList size={22} />}
        title="Todavía no hay información cargada"
        description="El Centro de Control se completa solo a medida que registres presupuestos, órdenes de compra, facturas, cobros y gastos. No se muestran datos de ejemplo."
        action={
          <div className={styles.welcomeActions}>
            <Link className={styles.linkButtonPrimary} to="/ordenes-compra">Cargar una orden de compra</Link>
            <Link className={styles.linkButton} to="/presupuestos">Crear un presupuesto</Link>
            <Link className={styles.linkButton} to="/ingresos">Registrar un movimiento</Link>
          </div>
        }
      />
    </Card>
  );
}

const resumirTipos = (tipos: TipoCaja[], cantidad = 2) =>
  tipos.length ? tipos.slice(0, cantidad).map((t) => `${t.etiqueta} ${formatMoney(t.importe)}`).join(" · ") : "Sin movimientos";

// Caja: si hay resúmenes del banco importados, muestra lo que realmente entró y salió de la cuenta
// y el saldo. Si no, lo cargado en el sistema (cobros y gastos), avisando que no es la caja completa.
function CajaPanel({ data, caja, label, mes }: { data: DashboardSummary; caja: CajaBanco | null; label: string; mes: number | null }) {
  const pendiente = (
    <KpiCard
      label="Pendiente de cobro"
      value={formatMoney(data.summary.pendienteCobro)}
      detail={data.documentosPendientesCobro > 0
        ? `${data.documentosPendientesCobro} ${data.documentosPendientesCobro === 1 ? "documento facturado" : "documentos facturados"} a la fecha`
        : "No hay facturas pendientes de cobro"}
      tone="warning"
      icon={<Clock size={16} />}
      to="/facturacion"
    />
  );

  if (!caja?.hayDatos) {
    return (
      <>
        <h2 className={styles.sectionTitle}>Caja <small>Lo cargado en el sistema · {label}</small></h2>
        <p className={styles.avisoCaja}><AlertTriangle size={16} aria-hidden="true" /><span>Esto no es la caja completa: solo suma los cobros y gastos cargados. <Link to="/banco">Importá el resumen del banco</Link> para ver lo que realmente entró y salió de la cuenta.</span></p>
        <section className={styles.kpis} aria-label="Caja">
          <KpiCard label="Cobrado" value={formatMoney(data.summary.ingresos)} detail={data.summary.ingresos > 0 ? `Cobros acreditados en ${label}` : `Sin cobros en ${label}`} tone="positive" icon={<TrendingUp size={16} />} to="/ingresos" />
          <KpiCard label="Pagado" value={formatMoney(data.summary.gastos)} detail={data.summary.gastos > 0 ? "Combustible y gastos cargados" : `Sin gastos en ${label}`} tone="negative" icon={<TrendingDown size={16} />} to="/gastos" />
          <KpiCard label="Resultado" value={formatMoney(data.summary.balance)} detail="Cobrado menos pagado (lo cargado)" tone="brand" valueTone={data.summary.balance > 0 ? "positive" : data.summary.balance < 0 ? "negative" : undefined} icon={<LineChart size={16} />} />
          {pendiente}
        </section>
      </>
    );
  }

  const sinResumenDelMes = mes !== null && caja.cantidad === 0;
  const avisos: ReactNode[] = [];
  if (sinResumenDelMes) avisos.push(`Todavía no hay movimientos del banco de ${label}: el saldo es el último conocido (${formatDate(caja.hasta)}).`);
  if (caja.mesesSinDatos.length) avisos.push(`Faltan los resúmenes de ${caja.mesesSinDatos.map((m) => MONTHS[m - 1].toLowerCase()).join(", ")}: los totales están incompletos.`);
  if (caja.cobrosSinOrden.cantidad) avisos.push(<>Entraron {caja.cobrosSinOrden.cantidad} transferencias de clientes ({formatMoney(caja.cobrosSinOrden.importe)}) que no tienen orden de pago cargada. <Link to="/banco">Ver en Banco</Link></>);
  if (caja.saldosIncompletos) avisos.push("Algunos días del resumen no permiten calcular el saldo exacto: revisá el resumen en Banco.");
  const neto = caja.neto;

  return (
    <>
      <h2 className={styles.sectionTitle}>Caja <small>Lo que entró y salió del Banco Macro · {label} · movimientos hasta el {formatDate(caja.hasta)}</small></h2>
      {avisos.length > 0 && (
        <ul className={styles.avisosCaja}>{avisos.map((a, i) => <li key={i}><AlertTriangle size={14} aria-hidden="true" /><span>{a}</span></li>)}</ul>
      )}
      <section className={styles.kpis} aria-label="Caja según el banco">
        <KpiCard label="Entró al banco" value={formatMoney(caja.entradas)} detail={resumirTipos(caja.entradasPorTipo)} tone="positive" icon={<TrendingUp size={16} />} to="/banco" />
        <KpiCard label="Salió del banco" value={formatMoney(caja.salidas)} detail={resumirTipos(caja.salidasPorTipo, 3)} tone="negative" icon={<TrendingDown size={16} />} to="/banco" />
        <KpiCard
          label="Saldo en el banco"
          value={caja.saldoFinal === null ? "—" : formatMoney(caja.saldoFinal)}
          detail={caja.saldoInicial === null ? "Sin saldo inicial" : `Empezó en ${formatMoney(caja.saldoInicial)} · ${neto === 0 ? "sin cambios" : `${neto > 0 ? "aumentó" : "bajó"} ${formatMoney(Math.abs(neto))}`}`}
          tone="brand"
          valueTone={neto > 0 ? "positive" : neto < 0 ? "negative" : undefined}
          icon={<Wallet size={16} />}
          to="/banco"
        />
        {pendiente}
      </section>
      {(caja.efectivoCobrado.importe > 0 || caja.chequesEnCartera.importe > 0) && (
        <p className={styles.fueraBanco}>
          Fuera del banco:
          {caja.efectivoCobrado.importe > 0 && <span> cobrado en efectivo en {label} <strong>{formatMoney(caja.efectivoCobrado.importe)}</strong>{caja.chequesEnCartera.importe > 0 ? " ·" : ""}</span>}
          {caja.chequesEnCartera.importe > 0 && <span> cheques en cartera <Link to="/cobros?seccion=cheques"><strong>{formatMoney(caja.chequesEnCartera.importe)}</strong> ({caja.chequesEnCartera.cantidad})</Link></span>}
        </p>
      )}
    </>
  );
}

function IncomeChart({ data, fiscal, caja, year }: { data: DashboardSummary; fiscal: ResumenFiscal | null; caja: CajaBanco | null; year: number }) {
  const banco = caja?.hayDatos ? caja : null;
  const [vista, setVista] = useState<"facturado" | "caja">(fiscal?.hayDatos ? "facturado" : "caja");
  const facturado = vista === "facturado";
  const months = useMemo(
    () => (facturado
      ? (fiscal?.mensual ?? []).map((m) => ({ month: m.mes, income: m.ventas, expense: m.compras }))
      : banco
        ? banco.porMes.map((m) => ({ month: m.mes, income: m.entradas, expense: m.salidas }))
        : data.charts.financialByMonth),
    [facturado, fiscal, data, banco],
  );
  const max = useMemo(() => Math.max(0, ...months.flatMap((item) => [item.income, item.expense])), [months]);
  const totals = months.reduce((acc, item) => ({ income: acc.income + item.income, expense: acc.expense + item.expense }), { income: 0, expense: 0 });
  const nombres = facturado ? { income: "Ventas", expense: "Compras" } : banco ? { income: "Entró", expense: "Salió" } : { income: "Cobrado", expense: "Pagado" };

  return (
    <Card
      className={styles.wide}
      title={facturado ? "Ventas y compras (ARCA)" : banco ? "Entró y salió del banco" : "Cobrado y pagado (caja)"}
      subtitle={`Por mes · ${year}${facturado ? " · sin IVA" : banco ? " · según los resúmenes del banco" : ""}`}
      actions={max > 0 ? (
        <div className={styles.legend}>
          <span><i className={styles.incomeKey} />{nombres.income}</span>
          <span><i className={styles.expenseKey} />{nombres.expense}</span>
        </div>
      ) : undefined}
    >
      <Tabs<"facturado" | "caja"> label="Vista del gráfico" tabs={[{ id: "facturado", label: "Facturado" }, { id: "caja", label: "Caja" }]} active={vista} onChange={setVista} />
      {max === 0 ? (
        <EmptyState icon={<LineChart size={20} />} title={`Sin movimientos en ${year}`} description={facturado ? "Importá los comprobantes de ARCA para ver las ventas y compras de cada mes." : "Cuando se registren cobros acreditados o gastos, el gráfico mostrará la evolución mes a mes."} />
      ) : (
        <>
          <div className={styles.chart} role="img" aria-label={`Ingresos ${formatMoney(totals.income)} y gastos ${formatMoney(totals.expense)} en ${year}`}>
            <span className={styles.chartMax}>{formatMoney(max)}</span>
            {months.map((item) => (
              <div className={styles.chartColumn} key={item.month}>
                <div className={styles.bars}>
                  <span className={styles.incomeBar} style={{ height: `${(Math.max(0, item.income) / max) * 100}%` }} title={`${MONTHS[item.month - 1]} · ${nombres.income} ${formatMoney(item.income)}`} />
                  <span className={styles.expenseBar} style={{ height: `${(Math.max(0, item.expense) / max) * 100}%` }} title={`${MONTHS[item.month - 1]} · ${nombres.expense} ${formatMoney(item.expense)}`} />
                </div>
                <small>{SHORT_MONTHS[item.month - 1]}</small>
              </div>
            ))}
          </div>
          <div className={styles.chartTotals}>
            <span>{nombres.income} del año <strong className={styles.positive}>{formatMoney(totals.income)}</strong></span>
            <span>{nombres.expense} del año <strong className={styles.negative}>{formatMoney(totals.expense)}</strong></span>
          </div>
        </>
      )}
    </Card>
  );
}

function CommercialCycle({ cycle }: { cycle: DashboardSummary["cycle"] }) {
  const max = Math.max(0, ...cycle.map((item) => item.importe));
  const empty = cycle.every((item) => item.cantidad === 0);
  const colors: Record<string, string> = { presupuestos: styles.barBudget, ordenes: styles.barOrder, facturado: styles.barInvoice, cobrado: styles.barCollected };

  return (
    <Card className={styles.narrow} title="Ciclo comercial" subtitle="Del presupuesto al cobro">
      {empty ? (
        <EmptyState icon={<FileText size={20} />} title="Sin documentos en curso" description="Acá vas a ver presupuestos enviados, órdenes sin facturar, facturas pendientes y cobros." />
      ) : (
        <div className={styles.cycle}>
          {cycle.map((item) => (
            <Link key={item.key} to={item.ruta} className={styles.cycleItem}>
              <span className={styles.cycleTop}>
                <span className={styles.cycleLabel}>{item.label} <span className={styles.muted}>· {item.cantidad}</span></span>
                <span className={styles.cycleAmount}>{item.cantidad === 0 ? "—" : item.importe > 0 ? formatMoney(item.importe) : "Sin importe"}</span>
              </span>
              <span className={styles.track}>
                <span className={`${styles.fill} ${colors[item.key] ?? ""}`} style={{ width: max > 0 ? `${(item.importe / max) * 100}%` : "0%" }} />
              </span>
            </Link>
          ))}
        </div>
      )}
    </Card>
  );
}

function AttentionPanel({ items }: { items: AttentionItem[] }) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? items : items.slice(0, ATTENTION_PREVIEW);
  const icon = (item: AttentionItem): ReactNode =>
    item.tipo === "presupuesto_enviado" ? <ClipboardList size={16} /> : item.tipo === "cobro_pendiente" ? <CircleDollarSign size={16} /> : item.prioridad === "alta" ? <AlertCircle size={16} /> : <FileText size={16} />;

  return (
    <Card
      className={styles.wide}
      title="Requiere atención"
      actions={items.length > 0 ? <span className={styles.countBadge}>{items.length} {items.length === 1 ? "pendiente" : "pendientes"}</span> : undefined}
    >
      {items.length === 0 ? (
        <EmptyState icon={<CheckCircle2 size={20} />} title="Todo al día" description="No hay órdenes, facturas, cobros ni presupuestos que requieran seguimiento." />
      ) : (
        <>
          <ul className={styles.attentionList}>
            {visible.map((item) => (
              <li key={`${item.tipo}-${item.id}`}>
                <Link to={item.ruta} className={styles.attentionItem}>
                  <span className={`${styles.attentionIcon} ${item.prioridad === "alta" ? styles.high : styles.medium}`} aria-hidden="true">{icon(item)}</span>
                  <span className={styles.attentionText}>
                    <strong>{item.titulo}</strong>
                    <small>{item.detalle}{item.fecha ? ` · ${formatDate(item.fecha)}` : ""}</small>
                  </span>
                  {item.importe !== undefined && <span className={styles.attentionAmount}>{formatMoney(item.importe)}</span>}
                  <ChevronRight size={16} className={styles.chevron} aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
          {items.length > ATTENTION_PREVIEW && (
            <Button variant="ghost" size="sm" onClick={() => setExpanded((value) => !value)}>
              {expanded ? "Ver menos" : `Ver ${items.length - ATTENTION_PREVIEW} más`}
            </Button>
          )}
        </>
      )}
    </Card>
  );
}

function FuelPanel({ fuel, label }: { fuel: DashboardSummary["fuel"]; label: string }) {
  const max = Math.max(0, ...fuel.porTipo.map((item) => item.litros));

  return (
    <Card className={styles.narrow} title="Combustible" subtitle={`Cargas de ${label}`}>
      {fuel.cargas === 0 ? (
        <EmptyState
          icon={<Fuel size={20} />}
          title="Sin cargas en el período"
          description="Las cargas de combustible que registres aparecerán acá, separadas por tipo de equipo."
          action={<Link className={styles.inlineLink} to="/gastos-combustible">Ir a Combustible <ArrowRight size={14} /></Link>}
        />
      ) : (
        <>
          <div className={styles.fuelStats}>
            <span><strong>{formatLiters(fuel.litros)}</strong><small>Litros cargados</small></span>
            <span><strong>{formatMoney(fuel.total)}</strong><small>{fuel.cargas} {fuel.cargas === 1 ? "carga" : "cargas"}</small></span>
          </div>
          <div className={styles.fuelList}>
            {fuel.porTipo.map((item) => (
              <div key={item.tipo} className={styles.fuelItem}>
                <span className={styles.fuelTop}><span>{FUEL_LABELS[item.tipo] ?? item.tipo}</span><span className={styles.muted}>{formatLiters(item.litros)} · {formatMoney(item.total)}</span></span>
                <span className={styles.track}><span className={`${styles.fill} ${styles.barOrder}`} style={{ width: max > 0 ? `${(item.litros / max) * 100}%` : "0%" }} /></span>
              </div>
            ))}
          </div>
        </>
      )}
    </Card>
  );
}

function RecentActivity({ items }: { items: DashboardSummary["recentActivity"] }) {
  return (
    <Card flush title="Actividad reciente" actions={items.length > 0 ? <Link className={styles.inlineLink} to="/ingresos">Ver movimientos <ArrowRight size={14} /></Link> : undefined}>
      {items.length === 0 ? (
        <EmptyState icon={<TrendingUp size={20} />} title="Todavía no hay movimientos" description="Los cobros acreditados, gastos y cargas de combustible se listarán acá a medida que se registren." />
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Fecha</th>
                <th scope="col">Concepto</th>
                <th scope="col">Origen</th>
                <th scope="col" className={styles.right}>Importe</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const origin = ORIGIN[item.source] ?? ORIGIN.manual;
                return (
                  <tr key={item.id}>
                    <td className={styles.muted}>{formatDate(item.date)}</td>
                    <td><span className={styles.concept}><span>{item.title}</span><small>{item.category}</small></span></td>
                    <td><StatusBadge status={origin.label} tone={origin.tone} /></td>
                    <td className={`${styles.right} ${styles.amount} ${item.type === "income" ? styles.positive : styles.negative}`}>
                      {item.type === "income" ? "+ " : "− "}{formatMoney(item.amount)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
