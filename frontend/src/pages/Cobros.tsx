import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Banknote, Clock, FileCheck, Pencil, Plus, ReceiptText, RefreshCw, Scale, Trash2, Wallet } from "lucide-react";
import { Button, Card, EmptyState, EnlaceCorreo, ErrorMessage, KpiCard, PageHeader, Skeleton, StatusBadge, Table, Tabs, cell, useFeedback } from "../components/ui";
import ModalCobro, { type CatalogosCobro } from "../components/cobros/ModalCobro";
import ModalFacturaCobro, { type FacturaEditable } from "../components/cobros/ModalFacturaCobro";
import ChequesSeccion from "../components/cobros/ChequesSeccion";
import ModalCertificados from "../components/cobros/ModalCertificados";
import styles from "../components/cobros/Cobros.module.css";
import type { Cobro, FacturaPendiente, ResumenCobros, RetencionListado } from "../types/Cobro";
import type { Cliente, CuentaBancaria, TipoRetencion } from "../types/Configuracion";
import type { Orden } from "../types/Orden";
import { eliminarCobro, eliminarFactura, listarCobros, listarFacturasPendientes, listarRetenciones, obtenerCobro } from "../services/CobroService";
import { obtenerFacturacion, type FacturaListado } from "../services/FacturaService";
import { listarCatalogo } from "../services/ConfiguracionService";
import { obtenerOrdenes } from "../services/OrdenService";
import { getErrorMessage } from "../utils/errors";
import { formatDate, formatMoney, todayInputValue } from "../utils/format";

type Seccion = "ops" | "facturas" | "retenciones" | "cheques";
const SECCIONES: Array<{ id: Seccion; label: string }> = [
  { id: "ops", label: "Órdenes de pago" },
  { id: "facturas", label: "Facturas" },
  { id: "retenciones", label: "Retenciones a favor" },
  { id: "cheques", label: "Cheques" },
];
const inicioDeAnio = () => `${todayInputValue().slice(0, 4)}-01-01`;

export default function Cobros() {
  const { notify, confirm } = useFeedback();
  const [params, setParams] = useSearchParams();
  const seccionParam = params.get("seccion") as Seccion | null;
  const seccion: Seccion = SECCIONES.some((s) => s.id === seccionParam) ? seccionParam! : "ops";

  const [periodo, setPeriodo] = useState({ desde: inicioDeAnio(), hasta: "" });
  const [cobros, setCobros] = useState<Cobro[]>([]);
  const [resumen, setResumen] = useState<ResumenCobros | null>(null);
  const [facturas, setFacturas] = useState<FacturaListado[]>([]);
  const [saldos, setSaldos] = useState<FacturaPendiente[]>([]);
  const [retenciones, setRetenciones] = useState<{ lista: RetencionListado[]; total: number; porTipo: Array<{ tipo: string; total: number; cantidad: number }> }>({ lista: [], total: 0, porTipo: [] });
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [cuentas, setCuentas] = useState<CuentaBancaria[]>([]);
  const [tiposRetencion, setTiposRetencion] = useState<TipoRetencion[]>([]);
  const [ordenes, setOrdenes] = useState<Orden[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modalCobro, setModalCobro] = useState<{ open: boolean; cobro: Cobro | null; factura?: string }>({ open: false, cobro: null });
  const [modalFactura, setModalFactura] = useState<{ open: boolean; factura: FacturaEditable | null }>({ open: false, factura: null });
  const [modalCertificados, setModalCertificados] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const [c, f, s, r, cl, cu, tr, oc] = await Promise.all([
        listarCobros(periodo),
        obtenerFacturacion(),
        listarFacturasPendientes(true),
        listarRetenciones(periodo),
        listarCatalogo<Cliente>("clientes"),
        listarCatalogo<CuentaBancaria>("cuentas"),
        listarCatalogo<TipoRetencion>("retenciones"),
        obtenerOrdenes(),
      ]);
      setCobros(c.cobros);
      setResumen(c.resumen);
      setFacturas(f.filter((x) => x.origen === "factura"));
      setSaldos(s);
      setRetenciones({ lista: r.retenciones, total: r.resumen.total, porTipo: r.resumen.porTipo });
      setClientes(cl);
      setCuentas(cu);
      setTiposRetencion(tr);
      setOrdenes(oc);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "No se pudieron cargar los cobros."));
    } finally {
      setLoading(false);
    }
  }, [periodo]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  // Enlaces directos: ?open=<cobro> (editar) y ?nuevo=1&factura=<factura> (nuevo cobro de esa factura).
  useEffect(() => {
    const abrir = params.get("open");
    const nuevo = params.get("nuevo");
    if (!abrir && !nuevo) return;
    const limpiar = () => {
      const p = new URLSearchParams(params);
      p.delete("open"); p.delete("nuevo"); p.delete("factura");
      setParams(p, { replace: true });
    };
    if (abrir) {
      obtenerCobro(abrir)
        .then((c) => setModalCobro({ open: true, cobro: c }))
        .catch(() => notify({ type: "error", title: "No se encontró el cobro" }))
        .finally(limpiar);
    } else if (!loading) {
      setModalCobro({ open: true, cobro: null, factura: params.get("factura") ?? undefined });
      limpiar();
    }
  }, [params, setParams, notify, loading]);

  const catalogos: CatalogosCobro = useMemo(() => ({ clientes, cuentas, tiposRetencion, facturas: saldos }), [clientes, cuentas, tiposRetencion, saldos]);
  const saldoPorFactura = useMemo(() => new Map(saldos.map((s) => [s._id, s])), [saldos]);
  const pendienteCobro = useMemo(() => facturas.filter((f) => f.estado !== "Cancelada").reduce((s, f) => s + f.saldo, 0), [facturas]);
  const facturasConSaldo = facturas.filter((f) => f.estado !== "Cancelada" && f.saldo > 0.009).length;
  const vencidas = facturas.filter((f) => f.estado !== "Cancelada" && (f.diasAtraso ?? 0) > 0);

  const cambiarSeccion = (id: Seccion) => {
    const p = new URLSearchParams(params);
    if (id === "ops") p.delete("seccion");
    else p.set("seccion", id);
    setParams(p, { replace: true });
  };

  const editarCobro = async (id: string) => {
    try {
      setModalCobro({ open: true, cobro: await obtenerCobro(id) });
    } catch (requestError) {
      notify({ type: "error", title: "No se pudo abrir el cobro", message: getErrorMessage(requestError, "Intentá de nuevo.") });
    }
  };

  const borrarCobro = async (c: Cobro) => {
    const ok = await confirm({
      title: `¿Eliminar la orden de pago ${c.numeroOrdenPago}?`,
      message: "Se eliminan sus retenciones y el ingreso registrado por la transferencia. Las facturas vuelven a quedar con saldo.",
      confirmLabel: "Eliminar",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await eliminarCobro(c._id);
      notify({ type: "success", title: "Orden de pago eliminada" });
      await cargar();
    } catch (requestError) {
      notify({ type: "error", title: "No se pudo eliminar", message: getErrorMessage(requestError, "Intentá de nuevo.") });
    }
  };

  const borrarFactura = async (f: FacturaListado) => {
    const ok = await confirm({ title: `¿Eliminar la factura ${f.numero}?`, message: "Solo se puede eliminar si no tiene cobros.", confirmLabel: "Eliminar", tone: "danger" });
    if (!ok) return;
    try {
      await eliminarFactura(f.id);
      notify({ type: "success", title: "Factura eliminada" });
      await cargar();
    } catch (requestError) {
      notify({ type: "error", title: "No se pudo eliminar", message: getErrorMessage(requestError, "Intentá de nuevo.") });
    }
  };

  const guardado = async () => {
    setModalCobro({ open: false, cobro: null });
    setModalFactura({ open: false, factura: null });
    await cargar();
  };

  const filtroPeriodo = (
    <div className={styles.filters}>
      <label>Desde<input type="date" value={periodo.desde} onChange={(e) => setPeriodo((p) => ({ ...p, desde: e.target.value }))} /></label>
      <label>Hasta<input type="date" value={periodo.hasta} onChange={(e) => setPeriodo((p) => ({ ...p, hasta: e.target.value }))} /></label>
      {(periodo.desde || periodo.hasta) && <Button variant="ghost" size="sm" onClick={() => setPeriodo({ desde: "", hasta: "" })}>Ver todo</Button>}
    </div>
  );

  return (
    <div className={styles.page}>
      <PageHeader
        breadcrumbs={[{ label: "Facturación y cobranza" }, { label: "Cobros" }]}
        title="Cobros"
        description="Órdenes de pago de los clientes: qué facturas pagan, qué se retuvo y cómo pagaron el neto (transferencia, cheques o efectivo)."
        actions={
          <>
            <Button variant="secondary" icon={<FileCheck size={18} />} onClick={() => setModalCertificados(true)}>Leer certificados</Button>
            <Button variant="secondary" icon={<ReceiptText size={18} />} onClick={() => setModalFactura({ open: true, factura: null })}>Cargar factura</Button>
            <Button icon={<Plus size={18} />} onClick={() => setModalCobro({ open: true, cobro: null })}>Registrar orden de pago</Button>
          </>
        }
      />

      {resumen && (
        <section className={styles.kpis} aria-label="Resumen de cobranza">
          <KpiCard label="Pendiente de cobro" value={formatMoney(pendienteCobro)} detail={vencidas.length ? `${vencidas.length} ${vencidas.length === 1 ? "factura vencida" : "facturas vencidas"} · ${formatMoney(vencidas.reduce((s, f) => s + f.saldo, 0))}` : `${facturasConSaldo} ${facturasConSaldo === 1 ? "factura con saldo" : "facturas con saldo"}, ninguna vencida`} tone={vencidas.length ? "negative" : pendienteCobro > 0 ? "warning" : "positive"} icon={<Wallet size={16} />} />
          <KpiCard label="Cobrado neto" value={formatMoney(resumen.acreditado)} detail="Transferencias, cheques y efectivo del período" tone="positive" icon={<Banknote size={16} />} />
          <KpiCard label="Retenciones a favor" value={formatMoney(retenciones.total)} detail="En el período · no son gasto" tone="info" icon={<Scale size={16} />} />
          <KpiCard label="Sin acreditar" value={resumen.pendientesAcreditar} detail={resumen.pendientesAcreditar ? `${formatMoney(resumen.netoPendiente)} por entrar` : "Todo acreditado"} tone={resumen.pendientesAcreditar ? "warning" : "neutral"} icon={<Clock size={16} />} />
        </section>
      )}

      <Tabs<Seccion> label="Secciones de cobros" tabs={SECCIONES.map((s) => ({ ...s, count: s.id === "ops" ? cobros.length : s.id === "facturas" ? facturas.length : s.id === "retenciones" ? retenciones.lista.length : undefined }))} active={seccion} onChange={cambiarSeccion} />

      {loading && !resumen ? (
        <Card><Skeleton lines={6} label="Cargando cobros…" /></Card>
      ) : error ? (
        <Card>
          <ErrorMessage>{error}</ErrorMessage>
          <Button variant="secondary" icon={<RefreshCw size={16} />} onClick={() => void cargar()}>Reintentar</Button>
        </Card>
      ) : seccion === "ops" ? (
        <Card flush title="Órdenes de pago">
          {filtroPeriodo}
          {cobros.length === 0 ? (
            <EmptyState
              icon={<Banknote size={22} />}
              title="No hay órdenes de pago en este período"
              description={facturas.length ? "Cuando el cliente pague, registrá la orden de pago con sus retenciones." : "Primero cargá las facturas emitidas (o importalas desde la planilla)."}
              action={<Button icon={<Plus size={16} />} onClick={() => setModalCobro({ open: true, cobro: null })}>Registrar orden de pago</Button>}
            />
          ) : (
            <Table
              caption="Órdenes de pago"
              minWidth={860}
              columns={[{ label: "Orden de pago" }, { label: "Facturas" }, { label: "Bruto", align: "right" }, { label: "Retenciones", align: "right" }, { label: "Neto cobrado", align: "right" }, { label: "Estado" }, { label: "Acciones", srOnly: true }]}
            >
              {cobros.map((c) => (
                <tr key={c._id}>
                  <td data-label="Orden de pago">
                    <div className={cell.stack}>
                      <span className={styles.mono}>{c.numeroOrdenPago}</span>
                      <small>{formatDate(c.fecha)} · {c.cliente}</small>
                    </div>
                  </td>
                  <td data-label="Facturas"><span className={styles.mono}>{c.aplicaciones.map((a) => a.facturaNumero || "—").join(" + ")}</span></td>
                  <td data-label="Bruto" className={cell.right}>{formatMoney(c.importeBruto, 2)}</td>
                  <td data-label="Retenciones" className={cell.right}>{formatMoney(c.totalDescuentos, 2)}</td>
                  <td data-label="Neto cobrado" className={`${cell.right} ${cell.strong}`}>
                    <div className={cell.stack}>
                      <span>{formatMoney(c.netoCobrado, 2)}</span>
                      {c.medioPago && c.medioPago !== "Transferencia" ? <small>{c.medioPago === "Cheque" ? `${c.cheques?.length ?? 0} ${c.cheques?.length === 1 ? "cheque" : "cheques"}` : "Efectivo"}</small> : c.banco && <small>{c.banco}</small>}
                    </div>
                  </td>
                  <td data-label="Estado">
                    <div className={cell.stack}>
                      <StatusBadge status={c.estado} />
                      {c.fechaAcreditacion && c.estado === "Acreditado" && <small>{formatDate(c.fechaAcreditacion)}</small>}
                    </div>
                  </td>
                  <td data-label="">
                    <div className={cell.actions}>
                      <EnlaceCorreo url={c.enlaceCorreo} documento={`la orden de pago ${c.numeroOrdenPago}`} />
                      <Button variant="ghost" size="sm" iconOnly icon={<Pencil size={16} />} aria-label={`Editar orden de pago ${c.numeroOrdenPago}`} title="Editar" onClick={() => void editarCobro(c._id)} />
                      <Button variant="ghost" size="sm" iconOnly icon={<Trash2 size={16} />} aria-label={`Eliminar orden de pago ${c.numeroOrdenPago}`} title="Eliminar" onClick={() => void borrarCobro(c)} />
                    </div>
                  </td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      ) : seccion === "facturas" ? (
        <Card flush title="Facturas emitidas" subtitle="Saldo = total − lo aplicado por órdenes de pago acreditadas. Cobro esperado = fecha de factura + plazo de cobro (Configuración → Empresa).">
          {facturas.length === 0 ? (
            <EmptyState
              icon={<ReceiptText size={22} />}
              title="Todavía no hay facturas"
              description="Cargalas acá, desde el expediente de cada orden de compra o importándolas desde la planilla."
              action={<Button icon={<Plus size={16} />} onClick={() => setModalFactura({ open: true, factura: null })}>Cargar factura</Button>}
            />
          ) : (
            <Table
              caption="Facturas emitidas"
              minWidth={860}
              columns={[{ label: "Factura" }, { label: "Orden de compra" }, { label: "Total", align: "right" }, { label: "Cobrado", align: "right" }, { label: "Saldo", align: "right" }, { label: "Cobro esperado" }, { label: "Estado" }, { label: "Acciones", srOnly: true }]}
            >
              {facturas.map((f) => {
                const s = saldoPorFactura.get(f.id);
                const tieneCobros = (s?.comprometido ?? 0) > 0;
                const cobrable = f.estado !== "Cancelada" && (s?.saldo ?? f.saldo) > 0.009;
                return (
                  <tr key={f.id}>
                    <td data-label="Factura">
                      <div className={cell.stack}>
                        <span className={styles.mono}>{f.numero}</span>
                        <small>{formatDate(f.fecha)} · {f.cliente}</small>
                      </div>
                    </td>
                    <td data-label="Orden de compra">{f.ordenNumero ? <span className={styles.mono}>{f.ordenNumero}</span> : <StatusBadge status="Sin OC" tone="warning" />}</td>
                    <td data-label="Total" className={cell.right}>{formatMoney(f.total, 2)}</td>
                    <td data-label="Cobrado" className={cell.right}>{formatMoney(f.cobradoBruto, 2)}</td>
                    <td data-label="Saldo" className={`${cell.right} ${cell.strong}`}>{formatMoney(f.saldo, 2)}</td>
                    <td data-label="Cobro esperado">
                      {f.saldo > 0.009 && f.cobroEsperado ? (
                        <div className={cell.stack}>
                          <span>{formatDate(f.cobroEsperado)}</span>
                          {(f.diasAtraso ?? 0) > 0 && <small className={styles.atraso}>Vencida hace {f.diasAtraso} {f.diasAtraso === 1 ? "día" : "días"}</small>}
                        </div>
                      ) : (
                        <span className={cell.muted}>—</span>
                      )}
                    </td>
                    <td data-label="Estado"><StatusBadge status={f.estado} /></td>
                    <td data-label="">
                      <div className={cell.actions}>
                        <EnlaceCorreo url={f.enlaceCorreo} documento={`la factura ${f.numero}`} />
                        {cobrable && <Button variant="ghost" size="sm" onClick={() => setModalCobro({ open: true, cobro: null, factura: f.id })}>Cobrar</Button>}
                        <Button
                          variant="ghost" size="sm" iconOnly icon={<Pencil size={16} />} aria-label={`Editar factura ${f.numero}`} title="Editar"
                          onClick={() => setModalFactura({ open: true, factura: { _id: f.id, numero: f.numero ?? "", fecha: f.fecha, cliente: f.cliente, ordenId: f.ordenId, neto: f.neto ?? 0, iva: f.iva ?? 0, observaciones: f.observaciones, enlaceCorreo: f.enlaceCorreo, tieneCobros } })}
                        />
                        {!tieneCobros && <Button variant="ghost" size="sm" iconOnly icon={<Trash2 size={16} />} aria-label={`Eliminar factura ${f.numero}`} title="Eliminar" onClick={() => void borrarFactura(f)} />}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </Table>
          )}
        </Card>
      ) : seccion === "cheques" ? (
        <ChequesSeccion onCambio={() => void cargar()} />
      ) : (
        <Card flush title="Retenciones a favor" subtitle="Lo que retuvieron los clientes al pagar. Se computa contra cada impuesto; no es un gasto.">
          {filtroPeriodo}
          {retenciones.porTipo.length > 0 && (
            <div className={styles.tipos}>
              {retenciones.porTipo.map((t) => (
                <div key={t.tipo} className={styles.tipo}>
                  <span>{t.tipo}</span>
                  <strong>{formatMoney(t.total, 2)}</strong>
                  <small className={styles.sub}>{t.cantidad} {t.cantidad === 1 ? "certificado" : "certificados"}</small>
                </div>
              ))}
            </div>
          )}
          {retenciones.lista.length === 0 ? (
            <EmptyState icon={<Scale size={22} />} title="Sin retenciones en este período" description="Se cargan dentro de cada orden de pago." />
          ) : (
            <Table caption="Retenciones" minWidth={720} columns={[{ label: "Fecha" }, { label: "Impuesto" }, { label: "Certificado" }, { label: "Orden de pago" }, { label: "Factura" }, { label: "Importe", align: "right" }]}>
              {retenciones.lista.map((r) => (
                <tr key={r._id}>
                  <td data-label="Fecha">{formatDate(r.fecha)}</td>
                  <td data-label="Impuesto">{r.tipo}</td>
                  <td data-label="Certificado" className={r.certificado ? cell.mono : cell.muted}>{r.certificado || "Sin certificado"}</td>
                  <td data-label="Orden de pago">
                    <div className={cell.stack}><span className={styles.mono}>{r.numeroOrdenPago}</span><small>{r.cliente}</small></div>
                  </td>
                  <td data-label="Factura" className={r.facturaNumero ? cell.mono : cell.muted}>{r.facturaNumero || "Toda la OP"}</td>
                  <td data-label="Importe" className={`${cell.right} ${cell.strong}`}>{formatMoney(r.importe, 2)}</td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      )}

      <ModalCobro
        open={modalCobro.open}
        cobro={modalCobro.cobro}
        facturaInicial={modalCobro.factura}
        catalogos={catalogos}
        onClose={() => setModalCobro({ open: false, cobro: null })}
        onSaved={() => void guardado()}
      />
      <ModalFacturaCobro
        open={modalFactura.open}
        factura={modalFactura.factura}
        clientes={clientes}
        ordenes={ordenes}
        onClose={() => setModalFactura({ open: false, factura: null })}
        onSaved={() => void guardado()}
      />
      <ModalCertificados
        open={modalCertificados}
        onClose={() => setModalCertificados(false)}
        onApplied={() => { setModalCertificados(false); void cargar(); }}
      />
    </div>
  );
}
