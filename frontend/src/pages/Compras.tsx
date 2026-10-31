import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { FileUp, Pencil, Plus, Receipt, RefreshCw, Scale, ShoppingCart, Trash2, Truck } from "lucide-react";
import { Button, Card, EmptyState, EnlaceCorreo, ErrorMessage, KpiCard, PageHeader, SearchInput, Skeleton, Table, Tabs, cell, useFeedback } from "../components/ui";
import ModalCompra from "../components/compras/ModalCompra";
import ModalImportarArca from "../components/compras/ModalImportarArca";
import ModalTicket from "../components/compras/ModalTicket";
import SelectorAnio from "../components/compartidos/SelectorAnio";
import { useAnioTrabajo } from "../utils/anioTrabajo";
import styles from "../components/compras/Compras.module.css";
import { DESTINOS_COMPRA, discriminaIva, type Compra, type ComprobanteEmitido, type EstadoArca, type Proveedor, type TotalesCompras, type TotalesEmitidos } from "../types/Compra";
import type { Maquina } from "../types/Configuracion";
import { eliminarCompra, eliminarEmitido, listarCompras, listarEmitidos, listarProveedores, obtenerEstadoArca } from "../services/CompraService";
import { listarCatalogo } from "../services/ConfiguracionService";
import { getErrorMessage } from "../utils/errors";
import { puedeEditar } from "../utils/permisos";
import { formatDate, formatMoney } from "../utils/format";

type Seccion = "compras" | "proveedores" | "ventas";

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const numeroComprobante = (pv: number, numero: number) => `${String(pv).padStart(5, "0")}-${String(numero).padStart(8, "0")}`;
const conSigno = (c: { notaCredito: boolean }, n: number) => (c.notaCredito ? -n : n);

export default function Compras() {
  const editar = puedeEditar("compras");
  const { notify, confirm } = useFeedback();
  const [seccion, setSeccion] = useState<Seccion>("compras");
  const [anio, setAnio] = useAnioTrabajo();
  const [filtros, setFiltros] = useState({ mes: "", letra: "", destino: "" });
  const [recargarAnios, setRecargarAnios] = useState(0);
  const [busqueda, setBusqueda] = useState("");
  const [compras, setCompras] = useState<Compra[]>([]);
  const [totales, setTotales] = useState<TotalesCompras | null>(null);
  const [emitidos, setEmitidos] = useState<ComprobanteEmitido[]>([]);
  const [totalesVentas, setTotalesVentas] = useState<TotalesEmitidos | null>(null);
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [maquinas, setMaquinas] = useState<Maquina[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modal, setModal] = useState<{ open: boolean; item: Compra | null }>({ open: false, item: null });
  const [importar, setImportar] = useState(false);
  const [ticket, setTicket] = useState(false);
  const [estadoArca, setEstadoArca] = useState<EstadoArca | null>(null);
  const [params, setParams] = useSearchParams();

  // Enlaces directos desde el panel del contador: ?importar=1, ?nueva=1 y ?ticket=1.
  useEffect(() => {
    if (!editar || (!params.get("importar") && !params.get("nueva") && !params.get("ticket"))) return;
    if (params.get("importar")) setImportar(true);
    else if (params.get("ticket")) setTicket(true);
    else setModal({ open: true, item: null });
    setParams({}, { replace: true });
  }, [params, setParams, editar]);

  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      // Todo se separa por año; dentro del año se puede elegir un mes.
      const mes = filtros.mes ? Number(filtros.mes) : 0;
      const ultimoDia = mes ? new Date(Date.UTC(anio, mes, 0)).getUTCDate() : 31;
      const periodo = mes
        ? { desde: `${anio}-${String(mes).padStart(2, "0")}-01`, hasta: `${anio}-${String(mes).padStart(2, "0")}-${ultimoDia}` }
        : { desde: `${anio}-01-01`, hasta: `${anio}-12-31` };
      obtenerEstadoArca().then(setEstadoArca).catch(() => setEstadoArca(null));
      const [c, e, p] = await Promise.all([
        listarCompras({ ...periodo, letra: filtros.letra, destino: filtros.destino }),
        listarEmitidos(periodo),
        listarProveedores(),
      ]);
      setCompras(c.compras);
      setTotales(c.totales);
      setEmitidos(e.comprobantes);
      setTotalesVentas(e.totales);
      setProveedores(p);
    } catch (e) {
      setError(getErrorMessage(e, "No se pudieron cargar las compras."));
    } finally {
      setLoading(false);
    }
  }, [filtros, anio]);

  useEffect(() => {
    void cargar();
  }, [cargar]);
  useEffect(() => {
    listarCatalogo<Maquina>("maquinas").then(setMaquinas).catch(() => setMaquinas([]));
  }, []);

  const nombreMaquina = useMemo(() => new Map(maquinas.map((m) => [m._id, m.nombre])), [maquinas]);
  const texto = busqueda.trim().toLowerCase();
  const comprasVisibles = texto ? compras.filter((c) => `${c.proveedorNombre} ${c.proveedorCuit} ${c.descripcion} ${c.numero}`.toLowerCase().includes(texto)) : compras;
  const emitidosVisibles = texto ? emitidos.filter((c) => `${c.clienteNombre} ${c.clienteCuit} ${c.numero}`.toLowerCase().includes(texto)) : emitidos;
  const proveedoresVisibles = texto ? proveedores.filter((p) => `${p.razonSocial} ${p.cuit}`.toLowerCase().includes(texto)) : proveedores;
  const hayFiltros = Boolean(filtros.mes || filtros.letra || filtros.destino);

  const borrarCompra = async (c: Compra) => {
    const ok = await confirm({ title: "¿Eliminar esta compra?", message: `${c.tipo} ${numeroComprobante(c.puntoVenta, c.numero)} de ${c.proveedorNombre} · ${formatMoney(c.total, 2)}.`, confirmLabel: "Eliminar", tone: "danger" });
    if (!ok) return;
    try {
      await eliminarCompra(c._id);
      notify({ type: "success", title: "Compra eliminada" });
      await cargar();
    } catch (e) {
      notify({ type: "error", title: "No se pudo eliminar", message: getErrorMessage(e, "Intentá de nuevo.") });
    }
  };

  const borrarEmitido = async (c: ComprobanteEmitido) => {
    const ok = await confirm({ title: "¿Quitar este comprobante del libro de ventas?", message: `${c.tipo} ${numeroComprobante(c.puntoVenta, c.numero)} · ${c.clienteNombre}. La factura del sistema (si la hay) no se toca.`, confirmLabel: "Quitar", tone: "danger" });
    if (!ok) return;
    try {
      await eliminarEmitido(c._id);
      notify({ type: "success", title: "Comprobante quitado" });
      await cargar();
    } catch (e) {
      notify({ type: "error", title: "No se pudo quitar", message: getErrorMessage(e, "Intentá de nuevo.") });
    }
  };

  const sinCredito = compras.filter((c) => !discriminaIva(c.letra)).length;
  const sinClasificar = totales?.sinClasificar ?? 0;

  return (
    <div className={styles.page}>
      <PageHeader
        breadcrumbs={[{ label: "Finanzas" }, { label: "Compras e IVA" }]}
        title="Compras e IVA"
        description="Facturas de compra (A, B y C) y comprobantes de ARCA. Son el registro fiscal para IVA y Ganancias: no mueven dinero en Finanzas."
      />

      <SelectorAnio anio={anio} onChange={(a) => { setAnio(a); setFiltros((f) => ({ ...f, mes: "" })); }} recargar={recargarAnios} ayuda={`Compras, ventas e IVA de ${anio}`} />

      {editar && (
        <div className={styles.acciones}>
          <Button variant="secondary" icon={<FileUp size={18} />} onClick={() => setImportar(true)}>Importar de ARCA</Button>
          <Button variant="secondary" icon={<Receipt size={18} />} onClick={() => setTicket(true)}>Cargar ticket</Button>
          <Button icon={<Plus size={18} />} onClick={() => setModal({ open: true, item: null })}>Registrar compra</Button>
        </div>
      )}
      {estadoArca && (
        <p className={`${styles.estadoArca} ${estadoArca.vencida ? styles.estadoArcaVencido : ""}`}>
          {estadoArca.ultimaImportacion
            ? `Última importación de ARCA: ${estadoArca.diasDesdeImportacion === 0 ? "hoy" : estadoArca.diasDesdeImportacion === 1 ? "ayer" : `hace ${estadoArca.diasDesdeImportacion} días`}${estadoArca.comprasHasta ? ` · compras hasta el ${formatDate(estadoArca.comprasHasta)}` : ""}${estadoArca.ventasHasta ? ` · ventas hasta el ${formatDate(estadoArca.ventasHasta)}` : ""}.`
            : "Todavía no se importó nada de ARCA."}
          {estadoArca.vencida && " Conviene bajar «Mis Comprobantes» e importarlos."}
        </p>
      )}

      {totales && totalesVentas && (
        <section className={styles.kpis} aria-label="Resumen del período">
          <KpiCard label="IVA débito (ventas)" value={formatMoney(totalesVentas.debitoFiscal)} detail={`${totalesVentas.cantidad} comprobantes emitidos`} tone="warning" icon={<Receipt size={16} />} />
          <KpiCard label="IVA crédito (compras)" value={formatMoney(totales.creditoFiscal)} detail={sinCredito ? `${sinCredito} comprobantes B/C sin crédito` : `${totales.cantidad} compras`} tone="positive" icon={<ShoppingCart size={16} />} />
          <KpiCard label="Percepciones" value={formatMoney(totales.otrosTributos)} detail={sinClasificar > 0.009 ? `${formatMoney(sinClasificar)} sin clasificar (IVA o IIBB)` : `IVA ${formatMoney(totales.percepcionIva)} · IIBB ${formatMoney(totales.percepcionIibb)}`} tone={sinClasificar > 0.009 ? "warning" : "info"} icon={<Scale size={16} />} />
          <KpiCard label="Diferencia débito − crédito" value={formatMoney(totalesVentas.debitoFiscal - totales.creditoFiscal)} detail="Orientativo: el saldo con retenciones y saldos a favor está en Impuestos" tone="neutral" icon={<Scale size={16} />} />
        </section>
      )}

      <Tabs<Seccion>
        label="Secciones"
        tabs={[
          { id: "compras", label: "Compras", count: compras.length },
          { id: "ventas", label: "Ventas según ARCA", count: emitidos.length },
          { id: "proveedores", label: "Proveedores", count: proveedores.length },
        ]}
        active={seccion}
        onChange={setSeccion}
      />

      <Card flush>
        <div className={styles.filters}>
          <SearchInput value={busqueda} onChange={setBusqueda} placeholder={seccion === "ventas" ? "Buscar cliente o número" : "Buscar proveedor, CUIT o número"} />
          {seccion !== "proveedores" && (
            <>
              <label>Mes
                <select value={filtros.mes} onChange={(e) => setFiltros((f) => ({ ...f, mes: e.target.value }))}>
                  <option value="">Todo {anio}</option>
                  {MESES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
                </select>
              </label>
            </>
          )}
          {seccion === "compras" && (
            <>
              <label>Letra
                <select value={filtros.letra} onChange={(e) => setFiltros((f) => ({ ...f, letra: e.target.value }))}>
                  <option value="">Todas</option>
                  <option value="A">A (con crédito fiscal)</option>
                  <option value="B">B</option>
                  <option value="C">C</option>
                </select>
              </label>
              <label>Destino
                <select value={filtros.destino} onChange={(e) => setFiltros((f) => ({ ...f, destino: e.target.value }))}>
                  <option value="">Todos</option>
                  {DESTINOS_COMPRA.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </label>
            </>
          )}
          {hayFiltros && seccion !== "proveedores" && <Button variant="ghost" size="sm" onClick={() => setFiltros({ mes: "", letra: "", destino: "" })}>Todo {anio}</Button>}
        </div>

        {loading && compras.length === 0 && emitidos.length === 0 ? (
          <div className={styles.padded}><Skeleton lines={5} label="Cargando…" /></div>
        ) : error ? (
          <div className={styles.padded}>
            <ErrorMessage>{error}</ErrorMessage>
            <Button variant="secondary" icon={<RefreshCw size={16} />} onClick={() => void cargar()}>Reintentar</Button>
          </div>
        ) : seccion === "compras" ? (
          comprasVisibles.length === 0 ? (
            <EmptyState
              icon={<ShoppingCart size={22} />}
              title={hayFiltros || texto ? "No hay compras con estos filtros" : "Todavía no hay compras"}
              description={hayFiltros || texto ? `Probá con otro mes o tocá «Todo ${anio}».` : `No hay compras de ${anio}. Importá «Mis Comprobantes Recibidos» de ARCA o registrá una factura a mano.`}
              action={editar && !hayFiltros && !texto ? <Button icon={<FileUp size={16} />} onClick={() => setImportar(true)}>Importar de ARCA</Button> : undefined}
            />
          ) : (
            <Table
              caption="Compras"
              minWidth={960}
              columns={[{ label: "Fecha" }, { label: "Comprobante" }, { label: "Proveedor" }, { label: "Destino" }, { label: "Neto", align: "right" }, { label: "IVA", align: "right" }, { label: "Percep.", align: "right" }, { label: "Total", align: "right" }, { label: "Acciones", srOnly: true }]}
            >
              {comprasVisibles.map((c) => {
                const sinClas = Math.round((c.otrosTributos - c.percepcionIva - c.percepcionIibb) * 100) / 100;
                return (
                  <tr key={c._id}>
                    <td data-label="Fecha">{formatDate(c.fecha)}</td>
                    <td data-label="Comprobante">
                      <div className={cell.stack}>
                        <span>{c.tipo} {c.origen === "arca" && <span className={styles.etiqueta} title="Importado de ARCA">ARCA</span>}</span>
                        <small className={styles.mono}>{c.sinNumero ? "s/n" : numeroComprobante(c.puntoVenta, c.numero)}</small>
                      </div>
                    </td>
                    <td data-label="Proveedor">
                      <div className={`${cell.stack} ${styles.desc}`}>
                        <span>{c.proveedorNombre}</span>
                        <small>{[c.proveedorCuit, c.descripcion].filter(Boolean).join(" · ")}</small>
                      </div>
                    </td>
                    <td data-label="Destino">
                      <div className={cell.stack}>
                        <span>{c.destino}</span>
                        {c.maquinaId && <small>{nombreMaquina.get(c.maquinaId) ?? ""}</small>}
                      </div>
                    </td>
                    <td data-label="Neto" className={cell.right}>{formatMoney(conSigno(c, c.netoGravado), 2)}</td>
                    <td data-label="IVA" className={cell.right}>
                      {discriminaIva(c.letra) ? formatMoney(conSigno(c, c.totalIva), 2) : <span className={styles.muted} title="No da crédito fiscal">Sin crédito</span>}
                    </td>
                    <td data-label="Percep." className={cell.right}>
                      <div className={cell.stack}>
                        <span>{c.otrosTributos ? formatMoney(conSigno(c, c.otrosTributos), 2) : "—"}</span>
                        {sinClas > 0.009 && <small className={styles.errorTexto}>Sin clasificar</small>}
                      </div>
                    </td>
                    <td data-label="Total" className={`${cell.right} ${cell.strong} ${c.notaCredito ? styles.negativo : ""}`}>{formatMoney(conSigno(c, c.total), 2)}</td>
                    <td data-label="">
                      <div className={cell.actions}>
                        <EnlaceCorreo url={c.enlaceCorreo} documento="la factura de compra" />
                        {editar && <>
                          <Button variant="ghost" size="sm" iconOnly icon={<Pencil size={16} />} aria-label={`Editar compra ${c.proveedorNombre} ${c.numero}`} title={c.origen === "arca" ? "Clasificar" : "Editar"} onClick={() => setModal({ open: true, item: c })} />
                          <Button variant="ghost" size="sm" iconOnly icon={<Trash2 size={16} />} aria-label={`Eliminar compra ${c.proveedorNombre} ${c.numero}`} title="Eliminar" onClick={() => void borrarCompra(c)} />
                        </>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </Table>
          )
        ) : seccion === "ventas" ? (
          emitidosVisibles.length === 0 ? (
            <EmptyState
              icon={<Receipt size={22} />}
              title={hayFiltros || texto ? "No hay comprobantes con estos filtros" : "Todavía no importaste las ventas"}
              description={hayFiltros || texto ? "Probá con otro mes." : `No hay ventas de ${anio}. Importá «Mis Comprobantes Emitidos» de ARCA: arma el libro de ventas para el IVA sin crear deudas de cobro.`}
              action={editar && !hayFiltros && !texto ? <Button icon={<FileUp size={16} />} onClick={() => setImportar(true)}>Importar de ARCA</Button> : undefined}
            />
          ) : (
            <Table
              caption="Comprobantes emitidos según ARCA"
              minWidth={860}
              columns={[{ label: "Fecha" }, { label: "Comprobante" }, { label: "Cliente" }, { label: "Factura en el sistema" }, { label: "Neto", align: "right" }, { label: "IVA débito", align: "right" }, { label: "Total", align: "right" }, { label: "Acciones", srOnly: true }]}
            >
              {emitidosVisibles.map((c) => (
                <tr key={c._id}>
                  <td data-label="Fecha">{formatDate(c.fecha)}</td>
                  <td data-label="Comprobante">
                    <div className={cell.stack}><span>{c.tipo}</span><small className={styles.mono}>{numeroComprobante(c.puntoVenta, c.numero)}</small></div>
                  </td>
                  <td data-label="Cliente"><div className={cell.stack}><span>{c.clienteNombre}</span><small>{c.clienteCuit}</small></div></td>
                  <td data-label="Factura en el sistema">{c.facturaId ? c.facturaId.numero : <span className={styles.muted}>Solo libro IVA</span>}</td>
                  <td data-label="Neto" className={cell.right}>{formatMoney(conSigno(c, c.netoGravado), 2)}</td>
                  <td data-label="IVA débito" className={cell.right}>{formatMoney(conSigno(c, c.totalIva), 2)}</td>
                  <td data-label="Total" className={`${cell.right} ${cell.strong} ${c.notaCredito ? styles.negativo : ""}`}>{formatMoney(conSigno(c, c.total), 2)}</td>
                  <td data-label="">
                    {editar && <div className={cell.actions}><Button variant="ghost" size="sm" iconOnly icon={<Trash2 size={16} />} aria-label={`Quitar comprobante ${c.numero}`} title="Quitar del libro" onClick={() => void borrarEmitido(c)} /></div>}
                  </td>
                </tr>
              ))}
            </Table>
          )
        ) : proveedoresVisibles.length === 0 ? (
          <EmptyState icon={<Truck size={22} />} title={texto ? "Ningún proveedor coincide" : "Todavía no hay proveedores"} description="Se crean solos al registrar o importar compras." />
        ) : (
          <Table caption="Proveedores" minWidth={640} columns={[{ label: "Proveedor" }, { label: "CUIT" }, { label: "Comprobantes", align: "right" }, { label: "Total comprado", align: "right" }, { label: "Última compra" }]}>
            {proveedoresVisibles.map((p) => (
              <tr key={p._id}>
                <td data-label="Proveedor">{p.razonSocial}</td>
                <td data-label="CUIT" className={styles.mono}>{p.cuit || "—"}</td>
                <td data-label="Comprobantes" className={cell.right}>{p.cantidad}</td>
                <td data-label="Total comprado" className={`${cell.right} ${cell.strong}`}>{formatMoney(p.total, 2)}</td>
                <td data-label="Última compra">{p.ultima ? formatDate(p.ultima) : "—"}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      <ModalCompra
        open={modal.open}
        compra={modal.item}
        maquinas={maquinas}
        proveedores={proveedores}
        onClose={() => setModal({ open: false, item: null })}
        onSaved={() => { setModal({ open: false, item: null }); void cargar(); }}
      />
      <ModalTicket
        open={ticket}
        maquinas={maquinas}
        proveedores={proveedores}
        onClose={() => setTicket(false)}
        onSaved={() => { setTicket(false); void cargar(); }}
      />
      <ModalImportarArca
        open={importar}
        onClose={() => setImportar(false)}
        onImported={(tipo, anios) => {
          setImportar(false);
          setSeccion(tipo === "emitidos" ? "ventas" : "compras");
          setRecargarAnios((n) => n + 1);
          // Pasa al año de los comprobantes importados (si el archivo es de un solo año, a ese).
          const destino = anios.length ? Math.max(...anios) : anio;
          if (destino !== anio) setAnio(destino);
          else void cargar();
        }}
      />
    </div>
  );
}
