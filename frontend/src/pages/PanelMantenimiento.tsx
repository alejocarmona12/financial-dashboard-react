import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Cog, Fuel, Plus, RefreshCw, Tractor, Wrench } from "lucide-react";
import { Button, Card, EmptyState, ErrorMessage, PageHeader, Skeleton, Table, cell } from "../components/ui";
import ModalMantenimiento from "../components/mantenimiento/ModalMantenimiento";
import FotoMaquina from "../components/maquinas/FotoMaquina";
import styles from "../components/paneles/Paneles.module.css";
import type { Mantenimiento, ResumenMantenimiento } from "../types/Mantenimiento";
import type { Maquina, Persona } from "../types/Configuracion";
import type { Combustible } from "../types/Combustible";
import { listarMantenimientos } from "../services/MantenimientoService";
import { obtenerCargas } from "../services/CombustibleService";
import { listarCatalogo } from "../services/ConfiguracionService";
import { getErrorMessage } from "../utils/errors";
import { leerSesion } from "../utils/permisos";
import { formatDate, formatLiters, formatNumber } from "../utils/format";

// Pantalla de inicio de mantenimiento: las máquinas y lo último que se hizo. Sin importes ni finanzas.
export default function PanelMantenimiento() {
  const navigate = useNavigate();
  const nombre = leerSesion().name?.split(" ")[0] ?? "";
  const [maquinas, setMaquinas] = useState<Maquina[]>([]);
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [lista, setLista] = useState<Mantenimiento[]>([]);
  const [resumen, setResumen] = useState<ResumenMantenimiento | null>(null);
  const [cargas, setCargas] = useState<Combustible[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modal, setModal] = useState<{ open: boolean; maquinaId?: string }>({ open: false });

  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const [m, p, mant, comb] = await Promise.all([
        listarCatalogo<Maquina>("maquinas"),
        listarCatalogo<Persona>("personas"),
        listarMantenimientos({}),
        obtenerCargas().catch(() => [] as Combustible[]),
      ]);
      setMaquinas(m);
      setPersonas(p);
      setLista(mant.mantenimientos);
      setResumen(mant.resumen);
      setCargas(comb);
    } catch (e) {
      setError(getErrorMessage(e, "No se pudo cargar el panel."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const porMaquina = useMemo(() => new Map((resumen?.porMaquina ?? []).map((r) => [r.maquinaId, r])), [resumen]);
  const nombreMaquina = useMemo(() => new Map(maquinas.map((m) => [m._id, m.nombre])), [maquinas]);
  const activas = maquinas.filter((m) => m.activo);

  return (
    <div className={styles.page}>
      <PageHeader
        title={nombre ? `Hola, ${nombre}` : "Panel de mantenimiento"}
        description="Las máquinas, sus mantenimientos y las cargas de combustible."
      />

      <section className={styles.acciones} aria-label="Accesos rápidos">
        <button type="button" className={styles.accion} onClick={() => setModal({ open: true })} disabled={!activas.length}><Wrench size={20} /><span>Registrar mantenimiento<small>Repuestos, reparaciones, services</small></span></button>
        <button type="button" className={styles.accion} onClick={() => navigate("/gastos-combustible?nuevo=1")}><Fuel size={20} /><span>Cargar combustible<small>Litros por equipo</small></span></button>
        <button type="button" className={styles.accion} onClick={() => navigate("/mantenimiento")}><Cog size={20} /><span>Ver todos los mantenimientos<small>Historial por máquina</small></span></button>
      </section>

      {loading && !resumen ? (
        <Card><Skeleton lines={6} label="Cargando panel…" /></Card>
      ) : error ? (
        <Card>
          <ErrorMessage>{error}</ErrorMessage>
          <Button variant="secondary" icon={<RefreshCw size={16} />} onClick={() => void cargar()}>Reintentar</Button>
        </Card>
      ) : (
        <>
          {activas.length === 0 ? (
            <Card><EmptyState icon={<Tractor size={22} />} title="Todavía no hay máquinas cargadas" description="Pedile al dueño que las cargue en Configuración." /></Card>
          ) : (
            <section className={styles.maquinas} aria-label="Máquinas">
              {activas.map((m) => {
                const r = porMaquina.get(m._id);
                return (
                  <article key={m._id} className={styles.maquina}>
                    <FotoMaquina maquina={m} />
                    <span className={styles.maquinaNombre}><Tractor size={18} aria-hidden="true" />{m.nombre}</span>
                    <span className={styles.codigo}>{[m.patente, m.tipo].filter(Boolean).join(" · ")}</span>
                    <span className={styles.dato}>
                      {r ? `${r.cantidad} ${r.cantidad === 1 ? "mantenimiento" : "mantenimientos"} · último ${formatDate(r.ultimo)}` : "Sin mantenimientos registrados"}
                    </span>
                    {r?.horasUso !== undefined && <span className={styles.dato}>Horómetro: {formatNumber(r.horasUso)} h</span>}
                    <Button variant="secondary" size="sm" icon={<Plus size={16} />} onClick={() => setModal({ open: true, maquinaId: m._id })}>Registrar</Button>
                  </article>
                );
              })}
            </section>
          )}

          <div className={styles.columnas}>
            <Card flush title="Últimos mantenimientos" actions={<Button variant="ghost" size="sm" onClick={() => navigate("/mantenimiento")}>Ver todos</Button>}>
              {lista.length === 0 ? (
                <div className={styles.padded}><p className={styles.ok}>Todavía no hay mantenimientos registrados.</p></div>
              ) : (
                <Table caption="Últimos mantenimientos" minWidth={520} columns={[{ label: "Fecha" }, { label: "Máquina" }, { label: "Qué se hizo" }]}>
                  {lista.slice(0, 8).map((m) => (
                    <tr key={m._id}>
                      <td data-label="Fecha">{formatDate(m.fecha)}</td>
                      <td data-label="Máquina"><div className={cell.stack}><span>{nombreMaquina.get(m.maquinaId) ?? "—"}</span><small>{m.tipo}</small></div></td>
                      <td data-label="Qué se hizo" className={styles.desc}>{m.descripcion}</td>
                    </tr>
                  ))}
                </Table>
              )}
            </Card>
            <Card flush title="Últimas cargas de combustible" actions={<Button variant="ghost" size="sm" onClick={() => navigate("/gastos-combustible")}>Ver todas</Button>}>
              {cargas.length === 0 ? (
                <div className={styles.padded}><p className={styles.ok}>Todavía no hay cargas de combustible.</p></div>
              ) : (
                <Table caption="Últimas cargas" minWidth={420} columns={[{ label: "Fecha" }, { label: "Equipo" }, { label: "Litros", align: "right" }]}>
                  {[...cargas].sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 8).map((c) => (
                    <tr key={c._id}>
                      <td data-label="Fecha">{formatDate(c.fecha)}</td>
                      <td data-label="Equipo"><div className={cell.stack}><span>{c.equipo}</span><small>{c.operador}</small></div></td>
                      <td data-label="Litros" className={cell.right}>{formatLiters(c.litros)}</td>
                    </tr>
                  ))}
                </Table>
              )}
            </Card>
          </div>
        </>
      )}

      <ModalMantenimiento
        open={modal.open}
        mantenimiento={null}
        maquinaInicial={modal.maquinaId}
        maquinas={maquinas}
        personas={personas}
        proveedores={[]}
        onClose={() => setModal({ open: false })}
        onSaved={() => { setModal({ open: false }); void cargar(); }}
      />
    </div>
  );
}
