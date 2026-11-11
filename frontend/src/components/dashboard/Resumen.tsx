import { Link } from "react-router-dom";
import { ArrowRight, Landmark, ReceiptText, Scale, Wallet } from "lucide-react";
import { Card, EmptyState, KpiCard } from "../ui";
import type { CajaBanco, ResumenFiscal } from "../../services/DashboardService";
import type { Cobro } from "../../types/Cobro";
import { formatDate, formatMoney } from "../../utils/format";
import styles from "./Resumen.module.css";

const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

/** Las cuatro cifras de arriba: saldo del banco, ventas, Ganancias e IVA. */
export function CifrasPrincipales({ fiscal, caja, label }: { fiscal: ResumenFiscal | null; caja: CajaBanco | null; label: string }) {
  const banco = caja?.hayDatos ? caja : null;
  const g = fiscal?.ganancias;
  return (
    <section className={styles.kpis} aria-label="Cifras principales">
      <KpiCard
        label="Saldo en el banco"
        value={banco?.saldoFinal != null ? formatMoney(banco.saldoFinal) : "—"}
        detail={banco ? (banco.saldoInicial != null ? `${banco.neto >= 0 ? "Subió" : "Bajó"} ${formatMoney(Math.abs(banco.neto))} en ${label}` : "Sin saldo inicial") : "Importá el resumen del banco"}
        tone={!banco ? "neutral" : banco.neto >= 0 ? "positive" : "negative"}
        icon={<Wallet size={16} />}
        to="/banco"
      />
      <KpiCard label="Ventas" value={formatMoney(fiscal?.ventas.neto ?? 0)} detail={`${fiscal?.ventas.cantidad ?? 0} facturas · sin IVA`} tone="positive" icon={<ReceiptText size={16} />} to="/compras" />
      <KpiCard
        label={`Ganancias ${fiscal?.anio ?? ""}`}
        value={!g || g.faltanDatos ? "Faltan datos" : formatMoney(Math.abs(g.saldo ?? 0))}
        detail={!g || g.faltanDatos ? "Cargá la escala y las deducciones" : (g.saldo ?? 0) > 0 ? `A pagar · impuesto ${formatMoney(g.impuesto ?? 0)}` : "Saldo a favor"}
        tone={!g || g.faltanDatos ? "neutral" : (g.saldo ?? 0) > 0 ? "warning" : "positive"}
        icon={<Scale size={16} />}
        to="/impuestos?ver=ganancias"
      />
      <KpiCard
        label={`IVA · ${fiscal?.iva.etiqueta ?? ""}`}
        value={fiscal ? formatMoney(fiscal.iva.aPagar > 0 ? fiscal.iva.aPagar : fiscal.iva.aFavorAlCierre) : "—"}
        detail={fiscal && fiscal.iva.aPagar > 0 ? `A pagar estimado${fiscal.iva.provisorio ? " · provisorio" : ""}` : "Saldo a favor"}
        tone={fiscal && fiscal.iva.aPagar > 0 ? "warning" : "positive"}
        icon={<Landmark size={16} />}
        to="/impuestos"
      />
    </section>
  );
}

/** Saldo del banco a fin de cada mes, dibujado a escala. */
export function SaldoMensual({ caja, year }: { caja: CajaBanco | null; year: number }) {
  if (!caja?.hayDatos) {
    return (
      <Card className={styles.ancho} title="Saldo en el banco, mes a mes">
        <EmptyState icon={<Wallet size={20} />} title={`Sin resúmenes del banco de ${year}`} description="Importá el resumen del Macro en Banco para ver cómo se mueve el saldo." action={<Link className={styles.link} to="/banco">Ir a Banco <ArrowRight size={14} /></Link>} />
      </Card>
    );
  }
  const puntos = [{ etiqueta: "1/1", valor: caja.saldoInicial }, ...caja.porMes.map((m) => ({ etiqueta: MESES[m.mes - 1], valor: m.saldoFinal }))];
  const conDato = puntos.map((p, i) => ({ ...p, i })).filter((p): p is { etiqueta: string; valor: number; i: number } => p.valor !== null && p.valor !== undefined);
  const max = Math.max(1, ...conDato.map((p) => p.valor));
  const W = 600, H = 180, PAD = 8;
  const x = (i: number) => (i / (puntos.length - 1)) * W;
  const y = (v: number) => H - PAD - (Math.max(0, v) / max) * (H - PAD * 2);
  const linea = conDato.map((p) => `${x(p.i).toFixed(1)},${y(p.valor).toFixed(1)}`).join(" ");
  const area = conDato.length ? `M${x(conDato[0].i)},${H} L${linea.replace(/ /g, " L")} L${x(conDato[conDato.length - 1].i)},${H} Z` : "";
  const ultimo = conDato[conDato.length - 1];
  return (
    <Card className={styles.ancho} title="Saldo en el banco, mes a mes" subtitle={`Máximo ${formatMoney(max)} · según los resúmenes importados`}>
      <svg viewBox={`0 0 ${W} ${H}`} className={styles.grafico} role="img" aria-label={`Saldo a fin de cada mes de ${year}; último: ${ultimo ? formatMoney(ultimo.valor) : "sin datos"}`}>
        <line x1="0" y1={H - 0.5} x2={W} y2={H - 0.5} className={styles.eje} />
        <line x1="0" y1={y(max / 2)} x2={W} y2={y(max / 2)} className={styles.guia} />
        <path d={area} className={styles.area} />
        <polyline points={linea} className={styles.linea} />
        {ultimo && <circle cx={x(ultimo.i)} cy={y(ultimo.valor)} r="5" className={styles.punto} />}
      </svg>
      <div className={styles.meses} aria-hidden="true">
        {puntos.map((p) => <span key={p.etiqueta}>{p.etiqueta}</span>)}
      </div>
    </Card>
  );
}

const anillo = (pct: number) => {
  const C = 2 * Math.PI * 32;
  return `${((C * Math.min(100, Math.max(0, pct))) / 100).toFixed(1)} ${C.toFixed(1)}`;
};

/** Tres anillos para entender el año de un vistazo. */
export function ComoVieneElAnio({ fiscal }: { fiscal: ResumenFiscal | null }) {
  if (!fiscal?.hayDatos) return null;
  const margen = fiscal.ventas.neto > 0 ? Math.round((fiscal.resultadoFacturado / fiscal.ventas.neto) * 100) : 0;
  const g = fiscal.ganancias;
  const tasa = !g.faltanDatos && g.gananciaNeta > 0 && g.impuesto ? Math.round((g.impuesto / g.gananciaNeta) * 100) : null;
  const pagado = !g.faltanDatos && g.impuesto ? Math.round(((g.impuesto - (g.saldo ?? 0)) / g.impuesto) * 100) : null;
  const anillos = [
    { pct: margen, texto: `${margen}%`, label: "Margen sobre ventas", clase: styles.verde },
    { pct: tasa ?? 0, texto: tasa === null ? "—" : `${tasa}%`, label: "Tasa de Ganancias", clase: styles.amarillo },
    { pct: pagado ?? 0, texto: pagado === null ? "—" : `${pagado}%`, label: "Ganancias ya pagado", clase: styles.gris },
  ];
  return (
    <Card className={styles.angosto} title="Cómo viene el año">
      <div className={styles.anillos}>
        {anillos.map((a) => (
          <div key={a.label} className={styles.anillo}>
            <svg viewBox="0 0 80 80" role="img" aria-label={`${a.label}: ${a.texto}`}>
              <circle cx="40" cy="40" r="32" className={styles.pista} />
              <circle cx="40" cy="40" r="32" className={`${styles.avance} ${a.clase}`} strokeDasharray={anillo(a.pct)} transform="rotate(-90 40 40)" />
              <text x="40" y="45" textAnchor="middle" className={styles.anilloTexto}>{a.texto}</text>
            </svg>
            <span>{a.label}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

/** Los últimos cobros acreditados. */
export function UltimosCobros({ cobros }: { cobros: Cobro[] }) {
  const ultimos = [...cobros]
    .filter((c) => c.estado === "Acreditado")
    .sort((a, b) => (b.fechaAcreditacion ?? b.fecha).localeCompare(a.fechaAcreditacion ?? a.fecha))
    .slice(0, 5);
  return (
    <Card flush className={styles.ancho} title="Últimos cobros" actions={<Link className={styles.link} to="/cobros">Ver todos <ArrowRight size={14} /></Link>}>
      {ultimos.length === 0 ? (
        <EmptyState icon={<Wallet size={20} />} title="Todavía no hay cobros" description="Cuando registres una orden de pago, aparece acá." />
      ) : (
        <div className={styles.tablaWrap}>
          <table className={styles.tabla}>
            <thead>
              <tr><th>Cliente</th><th>Orden de pago</th><th>Cómo pagó</th><th className={styles.der}>Neto</th></tr>
            </thead>
            <tbody>
              {ultimos.map((c) => (
                <tr key={c._id}>
                  <td>{c.cliente}<small>{formatDate(c.fechaAcreditacion ?? c.fecha)}</small></td>
                  <td className={styles.mono}>{c.numeroOrdenPago}</td>
                  <td><span className={styles.estado}><i aria-hidden="true" />{c.medioPago && c.medioPago !== "Transferencia" ? c.medioPago : "Transferencia"}</span></td>
                  <td className={`${styles.der} ${styles.importe}`}>{formatMoney(c.netoCobrado)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
