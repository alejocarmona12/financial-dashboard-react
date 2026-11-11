import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { FinancialRecord } from "../../types/FinancialRecord";
import { Card, EmptyState } from "../ui";
import { formatMoney } from "../../utils/format";
import { colorToken } from "../../utils/tema";
import { useTema } from "../../hooks/useTema";
import styles from "./FinancialCharts.module.css";

const MONTHS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
// Colores de los tokens (cambian con el modo claro/oscuro): verde, ámbar, azul, rojo, gris.
const TOKENS_CATEGORIAS = ["--brand", "--accent", "--info", "--danger", "--neutral-dot", "--text-disabled"];

const compact = (value: number) =>
  Math.abs(value) >= 1_000_000 ? `$${(value / 1_000_000).toLocaleString("es-AR", { maximumFractionDigits: 1 })} M` : Math.abs(value) >= 1_000 ? `$${Math.round(value / 1_000)} k` : `$${value}`;

interface Props {
  records: FinancialRecord[];
  year: number;
}

export default function FinancialCharts({ records, year }: Props) {
  useTema(); // vuelve a dibujar con los colores del modo elegido
  const INCOME = colorToken("--chart-income");
  const EXPENSE = colorToken("--chart-expense");
  const GRID = colorToken("--chart-grid");
  const COLORS = TOKENS_CATEGORIAS.map((t) => colorToken(t));
  const yearKey = String(year);
  const yearRecords = records.filter((record) => record.date.slice(0, 4) === yearKey);

  if (yearRecords.length === 0) {
    return (
      <Card title={`Resumen anual ${year}`}>
        <EmptyState title={`Sin movimientos en ${year}`} description="Los gráficos se generan cuando hay ingresos o gastos registrados en el año." />
      </Card>
    );
  }

  const monthly = MONTHS.map((name, index) => {
    const month = String(index + 1).padStart(2, "0");
    const monthRecords = yearRecords.filter((record) => record.date.slice(5, 7) === month);
    const ingresos = monthRecords.filter((record) => record.type === "income").reduce((total, record) => total + record.amount, 0);
    const gastos = monthRecords.filter((record) => record.type === "expense").reduce((total, record) => total + record.amount, 0);
    return { name, ingresos, gastos, resultado: ingresos - gastos };
  });

  const expensesByCategory = Object.entries(
    yearRecords
      .filter((record) => record.type === "expense")
      .reduce<Record<string, number>>((totals, record) => {
        totals[record.category] = (totals[record.category] ?? 0) + record.amount;
        return totals;
      }, {})
  )
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);

  const tooltip = { formatter: (value: unknown) => formatMoney(Number(value), 2), contentStyle: { borderRadius: 8, border: "1px solid #e2e5dd", fontSize: 13 } };

  return (
    <div className={styles.grid}>
      <Card className={styles.wide} title="Resultado mensual" subtitle={`Ingresos menos gastos · ${year}`}>
        <div className={styles.chart}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={monthly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={GRID} />
              <XAxis dataKey="name" tickLine={false} axisLine={false} fontSize={12} />
              <YAxis tickFormatter={compact} tickLine={false} axisLine={false} fontSize={12} width={64} />
              <Tooltip {...tooltip} />
              <Line type="monotone" dataKey="resultado" name="Resultado" stroke={INCOME} strokeWidth={2.5} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>
      <Card title="Ingresos y gastos" subtitle={`Por mes · ${year}`}>
        <div className={styles.chart}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={monthly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={GRID} />
              <XAxis dataKey="name" tickLine={false} axisLine={false} fontSize={12} />
              <YAxis tickFormatter={compact} tickLine={false} axisLine={false} fontSize={12} width={64} />
              <Tooltip {...tooltip} />
              <Legend iconType="square" wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="ingresos" name="Ingresos" fill={INCOME} radius={[4, 4, 0, 0]} />
              <Bar dataKey="gastos" name="Gastos" fill={EXPENSE} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
      <Card title="Gastos por categoría" subtitle={String(year)}>
        {expensesByCategory.length === 0 ? (
          <EmptyState title="Sin gastos en el año" />
        ) : (
          <div className={styles.chart}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={expensesByCategory} dataKey="value" nameKey="name" innerRadius={56} outerRadius={84} paddingAngle={2}>
                  {expensesByCategory.map((item, index) => <Cell key={item.name} fill={COLORS[index % COLORS.length]} />)}
                </Pie>
                <Tooltip {...tooltip} />
                <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>
    </div>
  );
}
