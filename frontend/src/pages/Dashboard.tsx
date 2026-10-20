import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  CircleDollarSign,
  ClipboardList,
  Clock,
  FileText,
  Fuel,
  LineChart,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { obtenerResumenDashboard, type AttentionItem, type DashboardSummary } from "../services/DashboardService";
import { Button, Card, EmptyState, ErrorMessage, KpiCard, PageHeader, Skeleton, StatusBadge } from "../components/ui";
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

const currentYear = new Date().getFullYear();
const YEARS = Array.from({ length: 5 }, (_, index) => currentYear - index);

const periodLabel = (month: string, year: number) =>
  month === "all" ? "todo el historial" : month === "year" ? `el año ${year}` : `${MONTHS[Number(month)].toLowerCase()} ${year}`;

export default function Dashboard() {
  const [month, setMonth] = useState(String(new Date().getMonth()));
  const [year, setYear] = useState(currentYear);
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    obtenerResumenDashboard(month, year)
      .then((response) => {
        if (!active) return;
        setData(response);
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
        actions={
          <>
            <label className={styles.periodField}>
              <span>Período</span>
              <select value={month} onChange={(event) => setMonth(event.target.value)}>
                {MONTHS.map((name, index) => <option key={name} value={index}>{name}</option>)}
                <option value="year">Todo el año</option>
                <option value="all">Todo el historial</option>
              </select>
            </label>
            <label className={styles.periodField}>
              <span>Año</span>
              <select value={year} onChange={(event) => setYear(Number(event.target.value))} disabled={month === "all"}>
                {YEARS.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </label>
          </>
        }
      />

      {loading && !data ? (
        <LoadingState />
      ) : error ? (
        <div className={styles.stack}>
          <ErrorMessage>{error}</ErrorMessage>
          <div><Button variant="secondary" icon={<RefreshCw size={16} />} onClick={retry}>Reintentar</Button></div>
        </div>
      ) : data && !data.hasData ? (
        <WelcomeState />
      ) : data ? (
        <div className={`${styles.stack} ${loading ? styles.refreshing : ""}`} aria-busy={loading}>
          <section className={styles.kpis} aria-label="Indicadores principales">
            <KpiCard
              label="Ingresos"
              value={formatMoney(data.summary.ingresos)}
              detail={data.summary.ingresos > 0 ? `Acreditados en ${label}` : `Sin ingresos en ${label}`}
              tone="positive"
              icon={<TrendingUp size={16} />}
              to="/ingresos"
            />
            <KpiCard
              label="Gastos"
              value={formatMoney(data.summary.gastos)}
              detail={data.summary.gastos > 0 ? "Combustible y movimientos manuales" : `Sin gastos en ${label}`}
              tone="negative"
              icon={<TrendingDown size={16} />}
              to="/gastos"
            />
            <KpiCard
              label="Resultado"
              value={formatMoney(data.summary.balance)}
              detail="Ingresos menos gastos del período"
              tone="brand"
              valueTone={data.summary.balance > 0 ? "positive" : data.summary.balance < 0 ? "negative" : undefined}
              icon={<LineChart size={16} />}
            />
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
          </section>

          <div className={styles.row}>
            <IncomeChart data={data} year={year} />
            <CommercialCycle cycle={data.cycle} />
          </div>

          <div className={styles.row}>
            <AttentionPanel items={data.attention} />
            <FuelPanel fuel={data.fuel} label={label} />
          </div>

          <RecentActivity items={data.recentActivity} />
        </div>
      ) : null}
    </div>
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

function IncomeChart({ data, year }: { data: DashboardSummary; year: number }) {
  const months = data.charts.financialByMonth;
  const max = useMemo(() => Math.max(0, ...months.flatMap((item) => [item.income, item.expense])), [months]);
  const totals = months.reduce((acc, item) => ({ income: acc.income + item.income, expense: acc.expense + item.expense }), { income: 0, expense: 0 });

  return (
    <Card
      className={styles.wide}
      title="Ingresos y gastos"
      subtitle={`Por mes · ${year}`}
      actions={max > 0 ? (
        <div className={styles.legend}>
          <span><i className={styles.incomeKey} />Ingresos</span>
          <span><i className={styles.expenseKey} />Gastos</span>
        </div>
      ) : undefined}
    >
      {max === 0 ? (
        <EmptyState icon={<LineChart size={20} />} title={`Sin movimientos en ${year}`} description="Cuando se registren cobros acreditados o gastos, el gráfico mostrará la evolución mes a mes." />
      ) : (
        <>
          <div className={styles.chart} role="img" aria-label={`Ingresos ${formatMoney(totals.income)} y gastos ${formatMoney(totals.expense)} en ${year}`}>
            <span className={styles.chartMax}>{formatMoney(max)}</span>
            {months.map((item) => (
              <div className={styles.chartColumn} key={item.month}>
                <div className={styles.bars}>
                  <span className={styles.incomeBar} style={{ height: `${(item.income / max) * 100}%` }} title={`${MONTHS[item.month - 1]} · Ingresos ${formatMoney(item.income)}`} />
                  <span className={styles.expenseBar} style={{ height: `${(item.expense / max) * 100}%` }} title={`${MONTHS[item.month - 1]} · Gastos ${formatMoney(item.expense)}`} />
                </div>
                <small>{SHORT_MONTHS[item.month - 1]}</small>
              </div>
            ))}
          </div>
          <div className={styles.chartTotals}>
            <span>Ingresos del año <strong className={styles.positive}>{formatMoney(totals.income)}</strong></span>
            <span>Gastos del año <strong className={styles.negative}>{formatMoney(totals.expense)}</strong></span>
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
