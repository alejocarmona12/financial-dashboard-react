import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Pencil, Plus, RefreshCw, Tractor, Trash2, Wrench } from "lucide-react";
import { Button, Card, EmptyState, EnlaceCorreo, ErrorMessage, PageHeader, Skeleton, Table, cell, useFeedback } from "../components/ui";
import ModalMantenimiento from "../components/mantenimiento/ModalMantenimiento";
import FotoMaquina from "../components/maquinas/FotoMaquina";
import styles from "../components/mantenimiento/Mantenimiento.module.css";
import { TIPOS_MANTENIMIENTO, type Mantenimiento as MantenimientoT, type ResumenMantenimiento } from "../types/Mantenimiento";
import type { Maquina, Persona } from "../types/Configuracion";
import { eliminarMantenimiento, listarMantenimientos } from "../services/MantenimientoService";
import { listarCatalogo } from "../services/ConfiguracionService";
import { obtenerDetalleFinanciero } from "../services/DashboardService";
import { getErrorMessage } from "../utils/errors";
import { puedeEditar, veImportes } from "../utils/permisos";
import { formatDate, formatMoney, formatNumber, todayInputValue } from "../utils/format";

const inicioDeAnio = () => `${todayInputValue().slice(0, 4)}-01-01`;

export default function Mantenimiento() {
  const editar = puedeEditar("mantenimiento");
  const importes = veImportes();
  const navigate = useNavigate();
  const { notify, confirm } = useFeedback();
  const [maquinas, setMaquinas] = useState<Maquina[]>([]);
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [proveedores, setProveedores] = useState<string[]>([]);
  const [filtros, setFiltros] = useState({ desde: inicioDeAnio(), hasta: "", tipo: "", maquinaId: "" });
  const [lista, setLista] = useState<MantenimientoT[]>([]);
  const [resumen, setResumen] = useState<ResumenMantenimiento | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modal, setModal] = useState<{ open: boolean; item: MantenimientoT | null }>({ open: false, item: null });

  const cargarCatalogos = useCallback(async () => {
    // Los proveedores salen de Finanzas; si el usuario no tiene acceso, se sigue sin sugerencias.
    const [m, p, movimientos] = await Promise.all([listarCatalogo<Maquina>("maquinas"), listarCatalogo<Persona>("personas"), obtenerDetalleFinanciero().catch(() => [])]);
    setMaquinas(m);
    setPersonas(p);
    setProveedores([...new Set(movimientos.map((r) => (r.proveedor ?? "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)));
  }, []);

  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const data = await listarMantenimientos(filtros);
      setLista(data.mantenimientos);
      setResumen(data.resumen);
    } catch (e) {
      setError(getErrorMessage(e, "No se pudieron cargar los mantenimientos."));
    } finally {
      setLoading(false);
    }
  }, [filtros]);

  useEffect(() => {
    cargarCatalogos().catch((e) => setError(getErrorMessage(e, "No se pudieron cargar las máquinas.")));
  }, [cargarCatalogos]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  const nombreMaquina = useMemo(() => new Map(maquinas.map((m) => [m._id, m.patente && !m.nombre.includes(m.patente) ? `${m.nombre} (${m.patente})` : m.nombre])), [maquinas]);
  const nombrePersona = useMemo(() => new Map(personas.map((p) => [p._id, p.nombre])), [personas]);
  const porMaquina = useMemo(() => new Map((resumen?.porMaquina ?? []).map((r) => [r.maquinaId, r])), [resumen]);
  const maquinasVisibles = maquinas.filter((m) => m.activo || porMaquina.has(m._id));

  const eliminar = async (m: MantenimientoT) => {
    const ok = await confirm({ title: "¿Eliminar este mantenimiento?", message: `${formatMoney(m.importe, 2)} · ${formatDate(m.fecha)}. También se borra el gasto en Finanzas.`, confirmLabel: "Eliminar", tone: "danger" });
    if (!ok) return;
    try {
      await eliminarMantenimiento(m._id);
      notify({ type: "success", title: "Mantenimiento eliminado" });
      await cargar();
    } catch (e) {
      notify({ type: "error", title: "No se pudo eliminar", message: getErrorMessage(e, "Intentá de nuevo.") });
    }
  };

  const filtrarMaquina = (id: string) => setFiltros((f) => ({ ...f, maquinaId: f.maquinaId === id ? "" : id }));
  const hayFiltros = Boolean(filtros.desde || filtros.hasta || filtros.tipo || filtros.maquinaId);

  return (
    <div className={styles.page}>
      <PageHeader
        breadcrumbs={[{ label: importes ? "Finanzas" : "Máquinas" }, { label: "Mantenimiento" }]}
        title="Mantenimiento de máquinas"
        description={importes ? "Repuestos, reparaciones y services de cada máquina. Cada registro queda también como gasto en Finanzas." : "Repuestos, reparaciones y services de cada máquina."}
        actions={editar ? <Button icon={<Plus size={18} />} onClick={() => setModal({ open: true, item: null })} disabled={maquinas.length === 0}>Registrar mantenimiento</Button> : undefined}
      />

      {maquinas.length === 0 && !loading ? (
        <Card>
          <EmptyState
            icon={<Tractor size={22} />}
            title="Primero cargá las máquinas"
            description="En Configuración → Personal y máquinas podés cargarlas a mano o con «Sugeridos de la planilla» (PHDL001, PHT003, PHT005 y PHT006)."
            action={puedeEditar("configuracion") ? <Button variant="secondary" onClick={() => navigate("/configuracion?seccion=personal")}>Ir a Configuración</Button> : undefined}
          />
        </Card>
      ) : (
        <section className={styles.maquinas} aria-label="Gasto por máquina">
          {maquinasVisibles.map((m) => {
            const r = porMaquina.get(m._id);
            const activa = filtros.maquinaId === m._id;
            return (
              <article key={m._id} className={`${styles.maquina} ${activa ? styles.activa : ""}`}>
                <FotoMaquina maquina={m} />
                <button type="button" className={styles.maquinaBoton} aria-pressed={activa} onClick={() => filtrarMaquina(m._id)} title={activa ? "Ver todas las máquinas" : `Ver solo ${m.nombre}`}>
                  <span className={styles.maquinaNombre}><Tractor size={18} aria-hidden="true" />{m.nombre}</span>
                  <span className={styles.codigo}>{[m.patente, m.tipo].filter(Boolean).join(" · ")}</span>
                  {importes && <span className={styles.monto}>{formatMoney(r?.total ?? 0)}</span>}
                  <span className={styles.dato}>
                    {r ? `${r.cantidad} ${r.cantidad === 1 ? "registro" : "registros"} · último ${formatDate(r.ultimo)}${r.horasUso !== undefined ? ` · ${formatNumber(r.horasUso)} h` : ""}` : "Sin mantenimientos en el período"}
                  </span>
                </button>
              </article>
            );
          })}
        </section>
      )}

      <Card flush title={filtros.maquinaId ? `Mantenimientos de ${nombreMaquina.get(filtros.maquinaId) ?? "la máquina"}` : "Mantenimientos"} subtitle={resumen && importes && resumen.total !== null ? `Total del período: ${formatMoney(resumen.total, 2)}` : undefined}>
        <div className={styles.filters}>
          <label>Desde<input type="date" value={filtros.desde} onChange={(e) => setFiltros((f) => ({ ...f, desde: e.target.value }))} /></label>
          <label>Hasta<input type="date" value={filtros.hasta} onChange={(e) => setFiltros((f) => ({ ...f, hasta: e.target.value }))} /></label>
          <label>Tipo
            <select value={filtros.tipo} onChange={(e) => setFiltros((f) => ({ ...f, tipo: e.target.value }))}>
              <option value="">Todos</option>
              {TIPOS_MANTENIMIENTO.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          {hayFiltros && <Button variant="ghost" size="sm" onClick={() => setFiltros({ desde: "", hasta: "", tipo: "", maquinaId: "" })}>Ver todo</Button>}
        </div>
        {loading && lista.length === 0 ? (
          <div className={styles.padded}><Skeleton lines={5} label="Cargando mantenimientos…" /></div>
        ) : error ? (
          <div className={styles.padded}>
            <ErrorMessage>{error}</ErrorMessage>
            <Button variant="secondary" icon={<RefreshCw size={16} />} onClick={() => void cargar()}>Reintentar</Button>
          </div>
        ) : lista.length === 0 ? (
          <EmptyState
            icon={<Wrench size={22} />}
            title={hayFiltros ? "No hay mantenimientos con estos filtros" : "Todavía no hay mantenimientos"}
            description={hayFiltros ? "Probá con otras fechas o tocá «Ver todo»." : "Registrá lo que se compra o se arregla en cada máquina."}
            action={maquinas.length && editar ? <Button icon={<Plus size={16} />} onClick={() => setModal({ open: true, item: null })}>Registrar mantenimiento</Button> : undefined}
          />
        ) : (
          <Table
            caption="Mantenimientos"
            minWidth={820}
            columns={[{ label: "Fecha" }, { label: "Máquina" }, { label: "Qué se hizo" }, { label: "Proveedor" }, { label: "Importe", align: "right" }, { label: "Acciones", srOnly: true }]}
          >
            {lista.map((m) => (
              <tr key={m._id}>
                <td data-label="Fecha">{formatDate(m.fecha)}</td>
                <td data-label="Máquina">
                  <div className={cell.stack}>
                    <span>{nombreMaquina.get(m.maquinaId) ?? "—"}</span>
                    <small>{m.tipo}{m.horasUso !== undefined ? ` · ${formatNumber(m.horasUso)} h` : ""}</small>
                  </div>
                </td>
                <td data-label="Qué se hizo">
                  <div className={`${cell.stack} ${styles.desc}`}>
                    <span>{m.descripcion}</span>
                    {m.personas.length > 0 && <small>{m.personas.map((p) => nombrePersona.get(p) ?? "—").join(", ")}</small>}
                  </div>
                </td>
                <td data-label="Proveedor">
                  <div className={cell.stack}>
                    <span>{m.proveedor || "—"}</span>
                    {m.comprobante && <small>Fact. {m.comprobante}</small>}
                  </div>
                </td>
                <td data-label="Importe" className={`${cell.right} ${cell.strong}`}>{formatMoney(m.importe, 2)}</td>
                <td data-label="">
                  <div className={cell.actions}>
                    <EnlaceCorreo url={m.enlaceCorreo} documento="la factura del mantenimiento" />
                    {editar && <><Button variant="ghost" size="sm" iconOnly icon={<Pencil size={16} />} aria-label={`Editar mantenimiento del ${formatDate(m.fecha)}`} title="Editar" onClick={() => setModal({ open: true, item: m })} />
                    <Button variant="ghost" size="sm" iconOnly icon={<Trash2 size={16} />} aria-label={`Eliminar mantenimiento del ${formatDate(m.fecha)}`} title="Eliminar" onClick={() => void eliminar(m)} /></>}
                  </div>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      <ModalMantenimiento
        open={modal.open}
        mantenimiento={modal.item}
        maquinaInicial={filtros.maquinaId || undefined}
        maquinas={maquinas}
        personas={personas}
        proveedores={proveedores}
        onClose={() => setModal({ open: false, item: null })}
        onSaved={() => { setModal({ open: false, item: null }); void cargar(); void cargarCatalogos().catch(() => undefined); }}
      />
    </div>
  );
}
