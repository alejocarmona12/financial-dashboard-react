import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Clock, Hammer, Package, Pencil, Plus, ReceiptText, RefreshCw, Trash2, Wrench } from "lucide-react";
import { Button, Card, EmptyState, EnlaceCorreo, ErrorMessage, KpiCard, PageHeader, Skeleton, StatusBadge, Table, cell, useFeedback } from "../components/ui";
import ModalTaller, { type CatalogosTaller } from "../components/taller/ModalTaller";
import ModalFacturaCobro from "../components/cobros/ModalFacturaCobro";
import styles from "../components/taller/Taller.module.css";
import { ESTADOS_TALLER, TIPOS_TALLER, type ResumenTaller, type TrabajoTaller } from "../types/Taller";
import type { Cliente, Persona } from "../types/Configuracion";
import type { FacturaInput } from "../types/Cobro";
import { actualizarTaller, eliminarTaller, listarTaller } from "../services/TallerService";
import { listarCatalogo } from "../services/ConfiguracionService";
import { obtenerOrdenes } from "../services/OrdenService";
import { obtenerPresupuestos } from "../services/PresupuestoService";
import { obtenerFacturacion } from "../services/FacturaService";
import { getErrorMessage } from "../utils/errors";
import { formatDate, formatMoney, todayInputValue } from "../utils/format";
import { puedeEditar } from "../utils/permisos";

const VACIOS: CatalogosTaller = { clientes: [], personas: [], presupuestos: [], ordenes: [], facturas: [] };
const inicioDeAnio = () => `${todayInputValue().slice(0, 4)}-01-01`;
const TONO: Record<string, "info" | "warning" | "success" | "cancelled"> = { "En curso": "info", Terminado: "warning", Facturado: "success", Cancelado: "cancelled" };

export default function Taller() {
  const editar = puedeEditar("taller");
  const navigate = useNavigate();
  const { notify, confirm } = useFeedback();
  const [catalogos, setCatalogos] = useState<CatalogosTaller>(VACIOS);
  const [filtros, setFiltros] = useState({ desde: inicioDeAnio(), hasta: "", estado: "", tipo: "" });
  const [trabajos, setTrabajos] = useState<TrabajoTaller[]>([]);
  const [resumen, setResumen] = useState<ResumenTaller | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modal, setModal] = useState<{ open: boolean; trabajo: TrabajoTaller | null }>({ open: false, trabajo: null });
  const [facturar, setFacturar] = useState<TrabajoTaller | null>(null);

  const cargarCatalogos = useCallback(async () => {
    const [clientes, personas, presupuestos, ordenes, facturas] = await Promise.all([
      listarCatalogo<Cliente>("clientes"),
      listarCatalogo<Persona>("personas"),
      obtenerPresupuestos(),
      obtenerOrdenes(),
      obtenerFacturacion(),
    ]);
    setCatalogos({ clientes, personas, presupuestos, ordenes, facturas: facturas.filter((f) => f.origen === "factura") });
  }, []);

  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const data = await listarTaller(filtros);
      setTrabajos(data.trabajos);
      setResumen(data.resumen);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "No se pudieron cargar los trabajos de taller."));
    } finally {
      setLoading(false);
    }
  }, [filtros]);

  useEffect(() => {
    cargarCatalogos().catch((e) => setError(getErrorMessage(e, "No se pudieron cargar los datos.")));
  }, [cargarCatalogos]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  const nombres = useMemo(() => ({
    persona: new Map(catalogos.personas.map((p) => [p._id, p.nombre])),
    orden: new Map(catalogos.ordenes.map((o) => [o._id ?? "", o.numero])),
    factura: new Map(catalogos.facturas.map((f) => [f.id, f.numero ?? ""])),
    presupuesto: new Map(catalogos.presupuestos.map((p) => [p._id ?? "", p.numero])),
  }), [catalogos]);

  const recargarTodo = async () => {
    await Promise.all([cargar(), cargarCatalogos().catch(() => undefined)]);
  };

  const eliminar = async (t: TrabajoTaller) => {
    const ok = await confirm({ title: `¿Eliminar el trabajo ${t.numero}?`, message: t.facturaId ? "La factura vinculada no se borra." : "Esta acción no se puede deshacer.", confirmLabel: "Eliminar", tone: "danger" });
    if (!ok) return;
    try {
      await eliminarTaller(t._id);
      notify({ type: "success", title: "Trabajo eliminado" });
      await cargar();
    } catch (e) {
      notify({ type: "error", title: "No se pudo eliminar", message: getErrorMessage(e, "Intentá de nuevo.") });
    }
  };

  // Factura con los importes del trabajo; al guardarla queda vinculada.
  const inicialFactura = (t: TrabajoTaller): Partial<FacturaInput> => ({
    clienteId: t.clienteId ?? "",
    ordenId: t.ordenId ?? "",
    neto: t.neto,
    iva: t.iva,
    observaciones: `Trabajo de taller ${t.numero}: ${t.descripcion}`,
    enlaceCorreo: "",
  });
  const facturaGuardada = async (factura?: { _id: string; numero: string }) => {
    const t = facturar;
    setFacturar(null);
    if (!t || !factura) return;
    try {
      await actualizarTaller(t._id, { facturaId: factura._id });
      notify({ type: "success", title: `Trabajo ${t.numero} facturado`, message: `Factura ${factura.numero}` });
    } catch (e) {
      notify({ type: "error", title: "La factura se cargó pero no se pudo vincular", message: getErrorMessage(e, "Vinculala desde el trabajo.") });
    }
    await recargarTodo();
  };

  const hayFiltros = Boolean(filtros.estado || filtros.tipo || filtros.desde || filtros.hasta);

  return (
    <div className={styles.page}>
      <PageHeader
        breadcrumbs={[{ label: "Comercial" }, { label: "Trabajos taller" }]}
        title="Trabajos taller"
        description="Tornería, mecánica agrícola y metalúrgica. Separados de los trabajos de máquinas en el campo."
        actions={editar ? <Button icon={<Plus size={18} />} onClick={() => setModal({ open: true, trabajo: null })}>Nuevo trabajo de taller</Button> : undefined}
      />

      {resumen && (
        <section className={styles.kpis} aria-label="Resumen de taller">
          <KpiCard label="Trabajos" value={resumen.cantidad} detail={`${resumen.enCurso} en curso`} tone="brand" icon={<Wrench size={16} />} />
          <KpiCard label="Mano de obra" value={formatMoney(resumen.manoDeObra)} detail="Sin IVA, en el período" tone="info" icon={<Hammer size={16} />} />
          <KpiCard label="Materiales" value={formatMoney(resumen.materiales)} detail="Sin IVA, en el período" tone="neutral" icon={<Package size={16} />} />
          <KpiCard label="Sin facturar" value={resumen.sinFacturar} detail={resumen.sinFacturar ? `${formatMoney(resumen.netoSinFacturar)} sin IVA` : "Todo facturado"} tone={resumen.sinFacturar ? "warning" : "positive"} icon={<Clock size={16} />} />
        </section>
      )}

      <Card flush title="Trabajos de taller">
        <div className={styles.filters}>
          <label>Desde<input type="date" value={filtros.desde} onChange={(e) => setFiltros((f) => ({ ...f, desde: e.target.value }))} /></label>
          <label>Hasta<input type="date" value={filtros.hasta} onChange={(e) => setFiltros((f) => ({ ...f, hasta: e.target.value }))} /></label>
          <label>Tipo
            <select value={filtros.tipo} onChange={(e) => setFiltros((f) => ({ ...f, tipo: e.target.value }))}>
              <option value="">Todos</option>
              {TIPOS_TALLER.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label>Estado
            <select value={filtros.estado} onChange={(e) => setFiltros((f) => ({ ...f, estado: e.target.value }))}>
              <option value="">Todos</option>
              {ESTADOS_TALLER.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          {hayFiltros && <Button variant="ghost" size="sm" onClick={() => setFiltros({ desde: "", hasta: "", estado: "", tipo: "" })}>Ver todo</Button>}
        </div>

        {loading && trabajos.length === 0 ? (
          <div className={styles.padded}><Skeleton lines={5} label="Cargando trabajos de taller…" /></div>
        ) : error ? (
          <div className={styles.padded}>
            <ErrorMessage>{error}</ErrorMessage>
            <Button variant="secondary" icon={<RefreshCw size={16} />} onClick={() => void cargar()}>Reintentar</Button>
          </div>
        ) : trabajos.length === 0 ? (
          <EmptyState
            icon={<Wrench size={22} />}
            title={hayFiltros ? "No hay trabajos de taller con estos filtros" : "Todavía no hay trabajos de taller"}
            description={hayFiltros ? "Probá con otras fechas o tocá «Ver todo»." : "Cargá el primero con la mano de obra y los materiales usados."}
            action={editar ? <Button icon={<Plus size={16} />} onClick={() => setModal({ open: true, trabajo: null })}>Nuevo trabajo de taller</Button> : undefined}
          />
        ) : (
          <Table
            caption="Trabajos de taller"
            minWidth={900}
            columns={[{ label: "Trabajo" }, { label: "Cliente" }, { label: "Detalle" }, { label: "Total", align: "right" }, { label: "Vínculos" }, { label: "Estado" }, { label: "Acciones", srOnly: true }]}
          >
            {trabajos.map((t) => (
              <tr key={t._id}>
                <td data-label="Trabajo">
                  <div className={cell.stack}>
                    <span className={styles.mono}>{t.numero}</span>
                    <small>{formatDate(t.fecha)} · {t.tipo}</small>
                  </div>
                </td>
                <td data-label="Cliente">{t.cliente}</td>
                <td data-label="Detalle">
                  <div className={`${cell.stack} ${styles.desc}`}>
                    <span>{t.descripcion}</span>
                    <small>
                      {[t.equipo, t.personas.length ? t.personas.map((p) => nombres.persona.get(p) ?? "—").join(", ") : ""].filter(Boolean).join(" · ") || "—"}
                    </small>
                  </div>
                </td>
                <td data-label="Total" className={`${cell.right} ${cell.strong}`}>
                  <div className={cell.stack}>
                    <span>{formatMoney(t.total, 2)}</span>
                    <small>MO {formatMoney(t.manoDeObra)}{t.materiales ? ` · Mat. ${formatMoney(t.materiales)}` : ""}</small>
                  </div>
                </td>
                <td data-label="Vínculos">
                  <div className={cell.stack}>
                    {t.presupuestoId && <small>Presup. {nombres.presupuesto.get(t.presupuestoId) ?? "—"}</small>}
                    {t.ordenId && <small>OC {nombres.orden.get(t.ordenId) ?? "—"}</small>}
                    {t.facturaId && <small>Factura {nombres.factura.get(t.facturaId) ?? "—"}</small>}
                    {!t.presupuestoId && !t.ordenId && !t.facturaId && <small>—</small>}
                  </div>
                </td>
                <td data-label="Estado"><StatusBadge status={t.estado} tone={TONO[t.estado]} /></td>
                <td data-label="">
                  <div className={cell.actions}>
                    {editar && !t.facturaId && t.estado !== "Cancelado" && (
                      <Button variant="ghost" size="sm" icon={<ReceiptText size={16} />} onClick={() => setFacturar(t)}>Facturar</Button>
                    )}
                    {t.facturaId && <Button variant="ghost" size="sm" onClick={() => navigate("/cobros?seccion=facturas")}>Ver cobro</Button>}
                    <EnlaceCorreo url={t.enlaceCorreo} documento={`el trabajo ${t.numero}`} />
                    {editar && <><Button variant="ghost" size="sm" iconOnly icon={<Pencil size={16} />} aria-label={`Editar trabajo ${t.numero}`} title="Editar" onClick={() => setModal({ open: true, trabajo: t })} />
                    <Button variant="ghost" size="sm" iconOnly icon={<Trash2 size={16} />} aria-label={`Eliminar trabajo ${t.numero}`} title="Eliminar" onClick={() => void eliminar(t)} /></>}
                  </div>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      <ModalTaller
        open={modal.open}
        trabajo={modal.trabajo}
        catalogos={catalogos}
        onClose={() => setModal({ open: false, trabajo: null })}
        onSaved={() => { setModal({ open: false, trabajo: null }); void recargarTodo(); }}
      />
      <ModalFacturaCobro
        open={Boolean(facturar)}
        factura={null}
        clientes={catalogos.clientes}
        ordenes={catalogos.ordenes}
        inicial={facturar ? inicialFactura(facturar) : undefined}
        onClose={() => setFacturar(null)}
        onSaved={(f) => void facturaGuardada(f)}
      />
    </div>
  );
}
