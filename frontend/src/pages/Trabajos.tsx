import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, BriefcaseBusiness, Coins, FileWarning, Pencil, Plus, RefreshCw, Sprout, Trash2, Users } from "lucide-react";
import { Button, Card, EmptyState, ErrorMessage, KpiCard, PageHeader, Skeleton, StatusBadge, Table, cell, useFeedback } from "../components/ui";
import ModalTrabajo, { type Catalogos } from "../components/trabajos/ModalTrabajo";
import styles from "../components/trabajos/Trabajos.module.css";
import type { FiltrosTrabajos, ResumenTrabajos, Trabajo } from "../types/Trabajo";
import type { Cliente, Finca, Maquina, Persona, TipoLabor } from "../types/Configuracion";
import { eliminarTrabajo, listarTrabajos } from "../services/TrabajoService";
import { listarCatalogo } from "../services/ConfiguracionService";
import { obtenerOrdenes } from "../services/OrdenService";
import { getErrorMessage } from "../utils/errors";
import { formatDate, formatMoney, formatNumber, todayInputValue } from "../utils/format";
import { puedeEditar } from "../utils/permisos";

const inicioDeMes = () => `${todayInputValue().slice(0, 8)}01`;
const CATALOGOS_VACIOS: Catalogos = { clientes: [], fincas: [], labores: [], personas: [], maquinas: [], ordenes: [] };

export default function Trabajos() {
  const editar = puedeEditar("trabajos");
  const navigate = useNavigate();
  const { notify, confirm } = useFeedback();
  const [catalogos, setCatalogos] = useState<Catalogos>(CATALOGOS_VACIOS);
  const [filtros, setFiltros] = useState<FiltrosTrabajos>({ desde: inicioDeMes(), hasta: "" });
  const [trabajos, setTrabajos] = useState<Trabajo[]>([]);
  const [resumen, setResumen] = useState<ResumenTrabajos | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modal, setModal] = useState<{ open: boolean; trabajo: Trabajo | null }>({ open: false, trabajo: null });

  const cargarCatalogos = useCallback(async () => {
    const [clientes, fincas, labores, personas, maquinas, ordenes] = await Promise.all([
      listarCatalogo<Cliente>("clientes"),
      listarCatalogo<Finca>("fincas"),
      listarCatalogo<TipoLabor>("labores"),
      listarCatalogo<Persona>("personas"),
      listarCatalogo<Maquina>("maquinas"),
      obtenerOrdenes(),
    ]);
    setCatalogos({ clientes, fincas, labores, personas, maquinas, ordenes });
  }, []);

  const cargarTrabajos = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const data = await listarTrabajos(filtros);
      setTrabajos(data.trabajos);
      setResumen(data.resumen);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "No se pudieron cargar los trabajos."));
    } finally {
      setLoading(false);
    }
  }, [filtros]);

  useEffect(() => {
    cargarCatalogos().catch((requestError) => setError(getErrorMessage(requestError, "No se pudieron cargar los datos de Configuración.")));
  }, [cargarCatalogos]);

  useEffect(() => {
    void cargarTrabajos();
  }, [cargarTrabajos]);

  const nombres = useMemo(
    () => ({
      cliente: new Map(catalogos.clientes.map((c) => [c._id, c.nombre])),
      finca: new Map(catalogos.fincas.map((f) => [f._id, f.nombre])),
      persona: new Map(catalogos.personas.map((p) => [p._id, p.nombre])),
      orden: new Map(catalogos.ordenes.map((o) => [o._id ?? "", o.numero])),
    }),
    [catalogos]
  );

  const setFiltro = (campo: keyof FiltrosTrabajos, valor: string) => setFiltros((prev) => ({ ...prev, [campo]: valor }));
  const hayFiltrosExtra = Boolean(filtros.fincaId || filtros.laborId || filtros.personaId || filtros.orden);
  const faltaConfiguracion = catalogos.fincas.length === 0 || catalogos.labores.length === 0;

  const eliminar = async (trabajo: Trabajo) => {
    const ok = await confirm({
      title: "¿Eliminar este trabajo?",
      message: trabajo.ordenId ? "También se descuenta del total de la orden de compra asignada." : "Esta acción no se puede deshacer.",
      confirmLabel: "Eliminar",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await eliminarTrabajo(trabajo._id);
      notify({ type: "success", title: "Trabajo eliminado" });
      await cargarTrabajos();
    } catch (requestError) {
      notify({ type: "error", title: "No se pudo eliminar", message: getErrorMessage(requestError, "Intentá de nuevo.") });
    }
  };

  const guardado = async () => {
    setModal({ open: false, trabajo: null });
    await Promise.all([cargarTrabajos(), cargarCatalogos().catch(() => undefined)]);
  };

  const pagosOrdenados = useMemo(
    () => [...(resumen?.porPersona ?? [])].sort((a, b) => (nombres.persona.get(a.personaId) ?? "").localeCompare(nombres.persona.get(b.personaId) ?? "")),
    [resumen, nombres.persona]
  );

  return (
    <div className={styles.page}>
      <PageHeader
        title="Trabajos máquinas"
        description="Partes diarios de poda en el campo: qué se hizo, dónde, cuántas plantas y quién. Con esto se arma lo que hay que facturar y lo que hay que pagarle a cada maquinista."
        actions={editar ? <Button icon={<Plus size={18} />} onClick={() => setModal({ open: true, trabajo: null })} disabled={faltaConfiguracion}>Nuevo trabajo</Button> : undefined}
      />

      {faltaConfiguracion && !loading && (
        <Card>
          <EmptyState
            icon={<BriefcaseBusiness size={22} />}
            title="Primero cargá fincas y labores"
            description="Los trabajos se eligen de las listas de Configuración: fincas, labores con su precio, personal y máquinas."
            action={<Button variant="secondary" onClick={() => navigate("/configuracion?seccion=clientes")}>Ir a Configuración</Button>}
          />
        </Card>
      )}

      {resumen && (
        <section className={styles.kpis} aria-label="Resumen del período">
          <KpiCard label="Plantas trabajadas" value={formatNumber(resumen.plantas)} detail={`${resumen.cantidad} ${resumen.cantidad === 1 ? "parte" : "partes"}`} tone="brand" icon={<Sprout size={16} />} />
          <KpiCard label="A facturar (sin IVA)" value={formatMoney(resumen.neto)} detail={`${formatMoney(resumen.total)} con IVA`} tone="info" icon={<Coins size={16} />} />
          <KpiCard label="Pago a personal" value={formatMoney(resumen.costoPersonal)} detail={resumen.sinTarifa ? `${resumen.sinTarifa} sin tarifa definida` : "Según pago por planta de cada labor"} tone={resumen.sinTarifa ? "warning" : "neutral"} icon={<Users size={16} />} />
          <KpiCard label="Sin orden de compra" value={resumen.sinOrden} detail={resumen.sinOrden ? "Asignales la OC cuando llegue" : "Todos tienen OC"} tone={resumen.sinOrden ? "warning" : "positive"} icon={<FileWarning size={16} />} />
        </section>
      )}

      <div className={styles.grid}>
        <Card flush title="Partes de trabajo">
          <div className={styles.filters}>
            <label>Desde<input type="date" value={filtros.desde ?? ""} onChange={(e) => setFiltro("desde", e.target.value)} /></label>
            <label>Hasta<input type="date" value={filtros.hasta ?? ""} onChange={(e) => setFiltro("hasta", e.target.value)} /></label>
            <label>Finca
              <select value={filtros.fincaId ?? ""} onChange={(e) => setFiltro("fincaId", e.target.value)}>
                <option value="">Todas</option>
                {catalogos.fincas.map((f) => <option key={f._id} value={f._id}>{f.nombre}</option>)}
              </select>
            </label>
            <label>Labor
              <select value={filtros.laborId ?? ""} onChange={(e) => setFiltro("laborId", e.target.value)}>
                <option value="">Todas</option>
                {catalogos.labores.map((l) => <option key={l._id} value={l._id}>{l.nombre}</option>)}
              </select>
            </label>
            <label>Persona
              <select value={filtros.personaId ?? ""} onChange={(e) => setFiltro("personaId", e.target.value)}>
                <option value="">Todas</option>
                {catalogos.personas.map((p) => <option key={p._id} value={p._id}>{p.nombre}</option>)}
              </select>
            </label>
            <label>Orden
              <select value={filtros.orden ?? ""} onChange={(e) => setFiltro("orden", e.target.value)}>
                <option value="">Todas</option>
                <option value="sin">Sin orden de compra</option>
                <option value="con">Con orden de compra</option>
              </select>
            </label>
            {(hayFiltrosExtra || filtros.desde || filtros.hasta) && (
              <Button variant="ghost" size="sm" onClick={() => setFiltros({ desde: "", hasta: "" })}>Ver todo</Button>
            )}
          </div>

          {loading && trabajos.length === 0 ? (
            <div className={styles.padded}><Skeleton lines={5} label="Cargando trabajos…" /></div>
          ) : error ? (
            <div className={styles.padded}>
              <ErrorMessage>{error}</ErrorMessage>
              <Button variant="secondary" icon={<RefreshCw size={16} />} onClick={() => void cargarTrabajos()}>Reintentar</Button>
            </div>
          ) : trabajos.length === 0 ? (
            <EmptyState
              icon={<BriefcaseBusiness size={22} />}
              title={hayFiltrosExtra || filtros.desde || filtros.hasta ? "No hay trabajos en este período o filtro" : "Todavía no hay trabajos cargados"}
              description={hayFiltrosExtra || filtros.desde || filtros.hasta ? "Probá con otras fechas o tocá «Ver todo»." : "Cargá el primer parte con la fecha, la finca, la labor y las plantas."}
              action={!faltaConfiguracion && editar ? <Button icon={<Plus size={16} />} onClick={() => setModal({ open: true, trabajo: null })}>Nuevo trabajo</Button> : undefined}
            />
          ) : (
            <Table
              caption="Partes de trabajo"
              minWidth={820}
              columns={[
                { label: "Fecha" },
                { label: "Finca" },
                { label: "Labor" },
                { label: "Plantas", align: "right" },
                { label: "A facturar", align: "right" },
                { label: "Equipo" },
                { label: "Orden" },
                { label: "Acciones", srOnly: true },
              ]}
            >
              {trabajos.map((t) => {
                const esParte = Boolean(t.fincaId && t.laborId);
                return (
                  <tr key={t._id}>
                    <td data-label="Fecha">{t.fecha ? formatDate(t.fecha) : "—"}</td>
                    <td data-label="Finca">
                      {esParte ? (
                        <div className={cell.stack}>
                          <strong>{nombres.finca.get(t.fincaId!) ?? "—"}</strong>
                          <span className={styles.cliente}>{t.clienteId ? nombres.cliente.get(t.clienteId) : ""}</span>
                        </div>
                      ) : (
                        <span className={styles.legacy}>Cargado en la orden</span>
                      )}
                    </td>
                    <td data-label="Labor">{t.tipoTrabajo}</td>
                    <td data-label="Plantas" className={cell.right}>{formatNumber(t.cantidadPlantas)}</td>
                    <td data-label="A facturar" className={cell.right}>{formatMoney(t.neto, 2)}</td>
                    <td data-label="Equipo" className={styles.equipoCelda}>
                      {t.equipo?.length ? t.equipo.map((m) => nombres.persona.get(m.personaId) ?? "—").join(", ") : "—"}
                      {t.equipo?.length && (t.pagoPorPlanta === null || t.pagoPorPlanta === undefined) ? (
                        <span className={styles.cliente}><AlertTriangle size={12} aria-hidden="true" /> Sin tarifa de pago</span>
                      ) : null}
                    </td>
                    <td data-label="Orden">
                      {t.ordenId ? <span className={cell.mono}>{nombres.orden.get(t.ordenId) ?? "OC"}</span> : <StatusBadge status="Sin OC" tone="warning" />}
                    </td>
                    <td data-label="">
                      <div className={cell.actions}>
                        {esParte && editar && (
                          <Button variant="ghost" size="sm" iconOnly icon={<Pencil size={16} />} aria-label={`Editar trabajo del ${t.fecha ? formatDate(t.fecha) : ""}`} title="Editar" onClick={() => setModal({ open: true, trabajo: t })} />
                        )}
                        {editar && <Button variant="ghost" size="sm" iconOnly icon={<Trash2 size={16} />} aria-label="Eliminar trabajo" title="Eliminar" onClick={() => void eliminar(t)} />}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </Table>
          )}
        </Card>

        <Card flush title="Pago a personal" subtitle="Plantas × pago por planta, en el período filtrado.">
          {pagosOrdenados.length === 0 ? (
            <p className={`${styles.muted} ${styles.padded}`}>No hay trabajos con equipo en este período.</p>
          ) : (
            <>
              <ul className={styles.pagos}>
                {pagosOrdenados.map((p) => (
                  <li key={p.personaId}>
                    <span>
                      {nombres.persona.get(p.personaId) ?? "—"}
                      <small>{formatNumber(p.plantas)} plantas</small>
                    </span>
                    <strong>{formatMoney(p.importe, 2)}</strong>
                  </li>
                ))}
              </ul>
              <div className={styles.pagoTotal}><span>Total</span><span>{formatMoney(resumen?.costoPersonal ?? 0, 2)}</span></div>
              {resumen && resumen.sinTarifa > 0 && (
                <p className={styles.nota}>Hay {resumen.sinTarifa} {resumen.sinTarifa === 1 ? "parte" : "partes"} sin pago por planta definido en la labor: no suman al total. Completalo en Configuración → Labores y precios.</p>
              )}
            </>
          )}
        </Card>
      </div>

      <ModalTrabajo
        open={modal.open}
        trabajo={modal.trabajo}
        catalogos={catalogos}
        onClose={() => setModal({ open: false, trabajo: null })}
        onSaved={() => void guardado()}
      />
    </div>
  );
}
