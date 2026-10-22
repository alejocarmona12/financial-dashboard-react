import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Clock, FileSpreadsheet, FileText, Plus, ReceiptText, RefreshCw, SearchX } from "lucide-react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import styles from "./OrdenesCompra.module.css";
import TablaOrdenes from "../components/TablaOrdenes/TablaOrdenes";
import ModalNuevaOrden from "../components/ModalNuevaOrden/ModalNuevaOrden";
import ModalDetalleOrden from "../components/ModalDetalleOrden/ModalDetalleOrden";
import type { Orden, EstadoOrden } from "../types/Orden";
import { obtenerOrdenes, eliminarOrden } from "../services/OrdenService";
import { Button, Card, EmptyState, ErrorMessage, KpiCard, PageHeader, SearchInput, Skeleton, layout, useFeedback } from "../components/ui";
import { formatMoney } from "../utils/format";
import { getErrorMessage } from "../utils/errors";
import { puedeEditar } from "../utils/permisos";

const ESTADOS: Array<"Todas" | EstadoOrden> = ["Todas", "Pendiente", "Facturada", "Cobrada", "Cancelada"];

export default function OrdenesCompra() {
  const editar = puedeEditar("ordenes");
  const navigate = useNavigate();
  const { notify, confirm } = useFeedback();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [ordenes, setOrdenes] = useState<Orden[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [openModal, setOpenModal] = useState(false);
  const [openDetalle, setOpenDetalle] = useState(false);
  const [ordenSeleccionada, setOrdenSeleccionada] = useState<Orden | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const [estadoFiltro, setEstadoFiltro] = useState<"Todas" | EstadoOrden>("Todas");

  const cargarOrdenes = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      setOrdenes(await obtenerOrdenes());
    } catch (requestError) {
      setError(getErrorMessage(requestError, "No se pudieron cargar las órdenes de compra."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void cargarOrdenes();
  }, [cargarOrdenes]);

  useEffect(() => {
    if (location.state?.newOrder) {
      setOrdenSeleccionada(null);
      setOpenModal(true);
      window.history.replaceState({}, document.title, "/ordenes-compra");
    }
  }, [location.state]);

  // Abre el expediente cuando se llega desde una alerta del Centro de Control.
  useEffect(() => {
    const ordenId = searchParams.get("open");
    if (!ordenId || ordenes.length === 0) return;
    const orden = ordenes.find((item) => item._id === ordenId);
    if (orden) {
      setOrdenSeleccionada(orden);
      setOpenDetalle(true);
      setSearchParams({}, { replace: true });
    }
  }, [ordenes, searchParams, setSearchParams]);

  const nuevaOrden = () => {
    setOrdenSeleccionada(null);
    setOpenDetalle(false);
    setOpenModal(true);
  };

  const handleVer = (orden: Orden) => {
    setOrdenSeleccionada(orden);
    setOpenDetalle(true);
  };

  const handleEditar = (orden: Orden) => {
    setOpenDetalle(false);
    setOrdenSeleccionada(orden);
    setOpenModal(true);
  };

  const handleEliminar = async (orden: Orden) => {
    if (!orden._id) return;
    const ok = await confirm({
      title: `¿Eliminar la orden ${orden.numero}?`,
      message: "También se eliminan sus trabajos, facturas, cobros y retenciones cargados. Esta acción no se puede deshacer.",
      confirmLabel: "Eliminar orden",
      tone: "danger",
    });
    if (!ok) return;

    try {
      await eliminarOrden(orden._id);
      notify({ type: "success", title: "Orden eliminada", message: `La orden ${orden.numero} se eliminó.` });
      void cargarOrdenes();
    } catch (requestError) {
      notify({ type: "error", title: "No se pudo eliminar la orden", message: getErrorMessage(requestError, "Intentá de nuevo en unos minutos.") });
    }
  };

  const ordenesFiltradas = useMemo(() => {
    const termino = busqueda.trim().toLowerCase();
    return ordenes.filter((orden) => {
      const coincideBusqueda = !termino || [orden.numero, orden.cliente, orden.finca ?? ""].some((valor) => valor.toLowerCase().includes(termino));
      const coincideEstado = estadoFiltro === "Todas" || orden.estado === estadoFiltro;
      return coincideBusqueda && coincideEstado;
    });
  }, [ordenes, busqueda, estadoFiltro]);

  const resumen = useMemo(() => {
    const porEstado = (estado: EstadoOrden) => ordenes.filter((orden) => orden.estado === estado);
    const suma = (lista: Orden[]) => lista.reduce((acc, orden) => acc + orden.total, 0);
    const pendientes = porEstado("Pendiente");
    const facturadas = porEstado("Facturada");
    const cobradas = porEstado("Cobrada");
    return { pendientes, facturadas, cobradas, suma, activas: ordenes.filter((orden) => orden.estado !== "Cancelada") };
  }, [ordenes]);

  const hayFiltros = busqueda.trim() !== "" || estadoFiltro !== "Todas";
  const limpiarFiltros = () => {
    setBusqueda("");
    setEstadoFiltro("Todas");
  };

  const detalle = (lista: Orden[]) => (lista.length > 0 ? formatMoney(resumen.suma(lista)) : "Sin órdenes en este estado");

  return (
    <div className={styles.page}>
      <PageHeader
        breadcrumbs={[{ label: "Comercial" }, { label: "Órdenes de compra" }]}
        title="Órdenes de compra"
        description="Cada orden reúne sus trabajos, facturas, cobros y retenciones."
        actions={editar && (
          <>
            <Button variant="secondary" icon={<FileSpreadsheet size={18} />} onClick={() => navigate("/importar")}>Importar planilla</Button>
            <Button icon={<Plus size={18} />} onClick={nuevaOrden}>Nueva orden</Button>
          </>
        )}
      />

      {loading && ordenes.length === 0 ? (
        <Card><Skeleton lines={6} label="Cargando órdenes…" /></Card>
      ) : error ? (
        <div className={styles.stack}>
          <ErrorMessage>{error}</ErrorMessage>
          <div><Button variant="secondary" icon={<RefreshCw size={16} />} onClick={() => void cargarOrdenes()}>Reintentar</Button></div>
        </div>
      ) : ordenes.length === 0 ? (
        <Card>
          <EmptyState
            icon={<FileText size={22} />}
            title="Todavía no hay órdenes de compra"
            description="Cargá la primera orden para empezar a registrar trabajos, facturas y cobros."
            action={editar ? <Button icon={<Plus size={18} />} onClick={nuevaOrden}>Nueva orden</Button> : undefined}
          />
        </Card>
      ) : (
        <div className={styles.stack}>
          <section className={styles.kpis} aria-label="Resumen de órdenes">
            <KpiCard label="Sin facturar" value={resumen.pendientes.length} detail={detalle(resumen.pendientes)} tone="warning" icon={<Clock size={16} />} />
            <KpiCard label="Facturadas" value={resumen.facturadas.length} detail={detalle(resumen.facturadas)} tone="info" icon={<ReceiptText size={16} />} />
            <KpiCard label="Cobradas" value={resumen.cobradas.length} detail={detalle(resumen.cobradas)} tone="positive" icon={<CheckCircle2 size={16} />} />
            <KpiCard label="Total en órdenes" value={formatMoney(resumen.suma(resumen.activas))} detail={`${resumen.activas.length} ${resumen.activas.length === 1 ? "orden activa" : "órdenes activas"} (sin canceladas)`} tone="brand" icon={<FileText size={16} />} />
          </section>

          <Card flush>
            <div className={layout.filterBar}>
              <SearchInput value={busqueda} onChange={setBusqueda} placeholder="Buscar por número, cliente o finca" label="Buscar órdenes" />
              <select className={layout.filterSelect} value={estadoFiltro} onChange={(event) => setEstadoFiltro(event.target.value as "Todas" | EstadoOrden)} aria-label="Filtrar por estado">
                {ESTADOS.map((estado) => <option key={estado} value={estado}>{estado === "Todas" ? "Todos los estados" : estado}</option>)}
              </select>
              <span className={layout.resultCount}>{ordenesFiltradas.length} de {ordenes.length}</span>
            </div>

            {ordenesFiltradas.length === 0 ? (
              <EmptyState
                icon={<SearchX size={20} />}
                title="No hay órdenes que coincidan"
                description="Probá con otro término de búsqueda o cambiá el filtro de estado."
                action={hayFiltros ? <Button variant="secondary" onClick={limpiarFiltros}>Limpiar filtros</Button> : undefined}
              />
            ) : (
              <TablaOrdenes ordenes={ordenesFiltradas} onVer={handleVer} onEditar={editar ? handleEditar : undefined} onEliminar={editar ? handleEliminar : undefined} />
            )}
          </Card>
        </div>
      )}

      <ModalNuevaOrden
        open={openModal}
        orden={ordenSeleccionada}
        onClose={() => {
          setOpenModal(false);
          setOrdenSeleccionada(null);
        }}
        onSuccess={cargarOrdenes}
      />

      <ModalDetalleOrden
        open={openDetalle}
        orden={ordenSeleccionada}
        onEditar={editar ? handleEditar : undefined}
        onChanged={cargarOrdenes}
        onClose={() => {
          setOpenDetalle(false);
          setOrdenSeleccionada(null);
        }}
      />
    </div>
  );
}
