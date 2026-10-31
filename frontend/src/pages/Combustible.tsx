import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { DollarSign, Droplets, Fuel, Gauge, Plus, RefreshCw, SearchX } from "lucide-react";
import { obtenerCargas, crearCarga, actualizarCarga, eliminarCarga } from "../services/CombustibleService";
import type { Combustible } from "../types/Combustible";
import TablaCombustible from "../components/TablaCombustible/TablaCombustible";
import ModalNuevaCarga from "../components/ModalNuevaCarga/ModalNuevaCarga";
import ModalDetalleCarga from "../components/ModalDetalleCarga/ModalDetalleCarga";
import { Button, Card, EmptyState, ErrorMessage, KpiCard, PageHeader, SearchInput, Skeleton, layout, useFeedback } from "../components/ui";
import { formatLiters, formatMoney, parseDate } from "../utils/format";
import { getErrorMessage } from "../utils/errors";
import styles from "./Combustible.module.css";
import { puedeEditar, veImportes } from "../utils/permisos";

type TipoFiltro = "Todos" | Combustible["tipo"];

export default function CombustiblePage() {
  const editarCargas = puedeEditar("combustible");
  const importes = veImportes();
  const { notify, confirm } = useFeedback();
  const [cargas, setCargas] = useState<Combustible[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [tipoFiltro, setTipoFiltro] = useState<TipoFiltro>("Todos");
  const [modalCarga, setModalCarga] = useState(false);
  const [openDetalle, setOpenDetalle] = useState(false);
  const [cargaSeleccionada, setCargaSeleccionada] = useState<Combustible | null>(null);

  const cargarCargas = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      setCargas(await obtenerCargas());
    } catch (requestError) {
      setError(getErrorMessage(requestError, "No se pudieron cargar las cargas de combustible."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void cargarCargas();
  }, [cargarCargas]);

  const cargasFiltradas = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    return cargas.filter((carga) => {
      const coincideBusqueda = !texto || carga.equipo.toLowerCase().includes(texto) || carga.operador.toLowerCase().includes(texto);
      return coincideBusqueda && (tipoFiltro === "Todos" || carga.tipo === tipoFiltro);
    });
  }, [busqueda, tipoFiltro, cargas]);

  const mes = useMemo(() => {
    const ahora = new Date();
    const delMes = cargas.filter((carga) => {
      const fecha = parseDate(carga.fecha.slice(0, 10));
      return fecha !== null && fecha.getFullYear() === ahora.getFullYear() && fecha.getMonth() === ahora.getMonth();
    });
    const litros = delMes.reduce((acc, item) => acc + item.litros, 0);
    const gasto = delMes.reduce((acc, item) => acc + item.total, 0);
    return { cantidad: delMes.length, litros, gasto, promedio: litros > 0 ? gasto / litros : 0 };
  }, [cargas]);

  const abrirNueva = () => {
    setCargaSeleccionada(null);
    setOpenDetalle(false);
    setModalCarga(true);
  };

  // Enlace directo desde el panel de mantenimiento: ?nuevo=1 abre la carga.
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    if (!params.get("nuevo") || !editarCargas) return;
    setCargaSeleccionada(null);
    setModalCarga(true);
    setParams({}, { replace: true });
  }, [params, setParams, editarCargas]);

  const editar = (carga: Combustible) => {
    setOpenDetalle(false);
    setCargaSeleccionada(carga);
    setModalCarga(true);
  };

  const guardar = async (data: Combustible) => {
    if (cargaSeleccionada?._id) {
      await actualizarCarga(cargaSeleccionada._id, data);
      notify({ type: "success", title: "Carga actualizada" });
    } else {
      await crearCarga(data);
      notify({ type: "success", title: "Carga registrada", message: "También se registró como gasto en Finanzas." });
    }
    await cargarCargas();
  };

  const eliminar = async (carga: Combustible) => {
    if (!carga._id) return;
    const ok = await confirm({ title: "¿Eliminar esta carga?", message: `${carga.equipo} · ${formatMoney(carga.total, 2)}. También se elimina el gasto asociado en Finanzas.`, confirmLabel: "Eliminar carga", tone: "danger" });
    if (!ok) return;
    try {
      await eliminarCarga(carga._id);
      notify({ type: "success", title: "Carga eliminada" });
      await cargarCargas();
    } catch (requestError) {
      notify({ type: "error", title: "No se pudo eliminar la carga", message: getErrorMessage(requestError, "Intentá de nuevo.") });
    }
  };

  const nombreMes = new Date().toLocaleDateString("es-AR", { month: "long" });
  const sinCargasMes = mes.cantidad === 0 ? `Sin cargas en ${nombreMes}` : undefined;

  return (
    <div className={styles.page}>
      <PageHeader
        breadcrumbs={[{ label: importes ? "Finanzas" : "Máquinas" }, { label: "Combustible" }]}
        title="Combustible"
        description={importes ? "Cargas de combustible por equipo y operador. Cada carga se registra como gasto." : "Cargas de combustible por equipo y operador."}
        actions={editarCargas ? <Button icon={<Plus size={18} />} onClick={abrirNueva}>Nueva carga</Button> : undefined}
      />

      {loading && cargas.length === 0 ? (
        <Card><Skeleton lines={6} label="Cargando cargas…" /></Card>
      ) : error ? (
        <div className={styles.stack}>
          <ErrorMessage>{error}</ErrorMessage>
          <div><Button variant="secondary" icon={<RefreshCw size={16} />} onClick={() => void cargarCargas()}>Reintentar</Button></div>
        </div>
      ) : cargas.length === 0 ? (
        <Card>
          <EmptyState icon={<Fuel size={22} />} title="Todavía no hay cargas de combustible" description="Registrá la primera carga para controlar litros, costos y consumo por equipo." action={<Button icon={<Plus size={18} />} onClick={abrirNueva}>Nueva carga</Button>} />
        </Card>
      ) : (
        <div className={styles.stack}>
          <section className={styles.kpis} aria-label={`Resumen de ${nombreMes}`}>
            <KpiCard label="Litros del mes" value={formatLiters(mes.litros)} detail={sinCargasMes ?? `${mes.cantidad} ${mes.cantidad === 1 ? "carga" : "cargas"}`} tone="brand" icon={<Droplets size={16} />} />
            {importes && <><KpiCard label="Gasto del mes" value={formatMoney(mes.gasto)} detail={sinCargasMes ?? "Total pagado en combustible"} tone="negative" icon={<DollarSign size={16} />} />
            <KpiCard label="Precio promedio" value={mes.litros > 0 ? formatMoney(mes.promedio, 2) : "—"} detail={mes.litros > 0 ? "Por litro, este mes" : "Sin datos este mes"} tone="info" icon={<Gauge size={16} />} /></>}
          </section>

          <Card flush>
            <div className={layout.filterBar}>
              <SearchInput value={busqueda} onChange={setBusqueda} placeholder="Buscar por equipo u operador" label="Buscar cargas" />
              <select className={layout.filterSelect} value={tipoFiltro} onChange={(e) => setTipoFiltro(e.target.value as TipoFiltro)} aria-label="Filtrar por tipo de equipo">
                <option value="Todos">Todos los equipos</option>
                <option value="camioneta">Camionetas</option>
                <option value="tractor">Tractores</option>
                <option value="maquina">Máquinas</option>
              </select>
              <span className={layout.resultCount}>{cargasFiltradas.length} de {cargas.length}</span>
            </div>
            {cargasFiltradas.length === 0 ? (
              <EmptyState icon={<SearchX size={20} />} title="No hay cargas que coincidan" description="Probá con otro término o cambiá el tipo de equipo." action={<Button variant="secondary" onClick={() => { setBusqueda(""); setTipoFiltro("Todos"); }}>Limpiar filtros</Button>} />
            ) : (
              <TablaCombustible cargas={cargasFiltradas} onVer={(carga) => { setCargaSeleccionada(carga); setOpenDetalle(true); }} onEditar={editarCargas ? editar : undefined} onEliminar={editarCargas ? eliminar : undefined} />
            )}
          </Card>
        </div>
      )}

      <ModalNuevaCarga open={modalCarga} carga={cargaSeleccionada} onClose={() => setModalCarga(false)} onGuardar={guardar} />
      <ModalDetalleCarga open={openDetalle} carga={cargaSeleccionada} onEditar={editar} onClose={() => { setOpenDetalle(false); setCargaSeleccionada(null); }} />
    </div>
  );
}
