import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, CreditCard, FileSpreadsheet, FileUp, Landmark, Plus, Receipt, ReceiptText, RefreshCw, Scale, ShoppingCart } from "lucide-react";
import { Button, Card, ErrorMessage, KpiCard, PageHeader, Skeleton, Table, cell } from "../components/ui";
import styles from "../components/paneles/Paneles.module.css";
import type { MesIva, PosicionIva, ResultadoGanancias } from "../types/Impuestos";
import type { Compra, EstadoArca } from "../types/Compra";
import type { FacturaPendiente } from "../types/Cobro";
import { obtenerGanancias, obtenerPosicionIva } from "../services/ImpuestoService";
import { listarCompras, obtenerEstadoArca } from "../services/CompraService";
import { listarFacturasPendientes, listarRetenciones } from "../services/CobroService";
import { getErrorMessage } from "../utils/errors";
import { leerSesion } from "../utils/permisos";
import SelectorAnio from "../components/compartidos/SelectorAnio";
import { useAnioTrabajo } from "../utils/anioTrabajo";
import { formatDate, formatMoney } from "../utils/format";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const nombreMes = (p: string) => `${MESES[Number(p.slice(5, 7)) - 1]} ${p.slice(0, 4)}`;
const conDatos = (m: MesIva) => m.fuenteDebito !== "sin datos" || m.comprobantesCompra > 0 || m.retencionesIva > 0;

interface Datos {
  iva: PosicionIva;
  mesIva?: MesIva;
  ganancias: ResultadoGanancias;
  compras: Compra[];
  facturas: FacturaPendiente[];
  retencionesAnio: number;
  arca: EstadoArca | null;
}

// Pantalla de inicio del contador: lo fiscal en un solo lugar, separado del panel del dueño.
export default function PanelContador() {
  const navigate = useNavigate();
  const nombre = leerSesion().name?.split(" ")[0] ?? "";
  const [anio, setAnio] = useAnioTrabajo();
  const [datos, setDatos] = useState<Datos | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      // Todo es del año elegido arriba.
      const [iva, ganancias, compras, facturas, retenciones, arca] = await Promise.all([
        obtenerPosicionIva(anio),
        obtenerGanancias(anio),
        listarCompras({ desde: `${anio}-01-01`, hasta: `${anio}-12-31` }),
        listarFacturasPendientes(),
        listarRetenciones({ desde: `${anio}-01-01`, hasta: `${anio}-12-31` }),
        obtenerEstadoArca().catch(() => null),
      ]);
      setDatos({
        iva,
        mesIva: iva.meses.filter(conDatos).at(-1),
        ganancias,
        compras: compras.compras,
        facturas: facturas.filter((f) => f.saldo > 0.009),
        retencionesAnio: retenciones.resumen.total,
        arca,
      });
    } catch (e) {
      setError(getErrorMessage(e, "No se pudo cargar el panel."));
    } finally {
      setLoading(false);
    }
  }, [anio]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const sinClasificar = datos?.compras.filter((c) => c.otrosTributos - c.percepcionIva - c.percepcionIibb > 0.009).length ?? 0;
  const pendientes: Array<{ texto: string; accion: string; ir: string }> = [];
  if (datos) {
    if (datos.arca?.vencida)
      pendientes.push({ texto: datos.arca.diasDesdeImportacion === null ? "Todavía no se importó nada de ARCA." : `Hace ${datos.arca.diasDesdeImportacion} días que no se importa de ARCA: bajá «Mis Comprobantes» del año.`, accion: "Importar", ir: "/compras?importar=1" });
    if (sinClasificar) pendientes.push({ texto: `${sinClasificar} ${sinClasificar === 1 ? "compra tiene" : "compras tienen"} percepciones sin clasificar (IVA o IIBB).`, accion: "Clasificar", ir: "/compras" });
    for (const a of datos.iva.avisos) if (!a.includes("percepciones sin clasificar")) pendientes.push({ texto: a, accion: "Ver IVA", ir: "/impuestos" });
    for (const a of datos.ganancias.avisos) pendientes.push({ texto: a, accion: "Ver Ganancias", ir: "/impuestos?ver=ganancias" });
  }
  const mes = datos?.mesIva;
  const g = datos?.ganancias;
  const porCobrar = datos?.facturas.reduce((s, f) => s + f.saldo, 0) ?? 0;

  return (
    <div className={styles.page}>
      <PageHeader
        title={nombre ? `Hola, ${nombre}` : "Panel del contador"}
        description="Compras, IVA, Ganancias, facturas y retenciones de Ledesma · Poda y Servicios."
      />

      <SelectorAnio anio={anio} onChange={setAnio} ayuda={`Todo el panel muestra ${anio}`} />

      <section className={styles.acciones} aria-label="Accesos rápidos">
        <button type="button" className={styles.accion} onClick={() => navigate("/compras?importar=1")}><FileUp size={20} /><span>Importar de ARCA<small>Mis Comprobantes recibidos o emitidos</small></span></button>
        <button type="button" className={styles.accion} onClick={() => navigate("/compras?ticket=1")}><Receipt size={20} /><span>Cargar ticket<small>Lo que no aparece en ARCA</small></span></button>
        <button type="button" className={styles.accion} onClick={() => navigate("/compras?nueva=1")}><Plus size={20} /><span>Registrar compra<small>Factura A, B o C</small></span></button>
        <button type="button" className={styles.accion} onClick={() => navigate("/cobros?nuevo=1")}><CreditCard size={20} /><span>Registrar cobro<small>Orden de pago y retenciones</small></span></button>
        <button type="button" className={styles.accion} onClick={() => navigate("/impuestos")}><Landmark size={20} /><span>IVA y Ganancias<small>Posición mensual y anual</small></span></button>
      </section>

      {loading && !datos ? (
        <Card><Skeleton lines={6} label="Cargando panel…" /></Card>
      ) : error ? (
        <Card>
          <ErrorMessage>{error}</ErrorMessage>
          <Button variant="secondary" icon={<RefreshCw size={16} />} onClick={() => void cargar()}>Reintentar</Button>
        </Card>
      ) : datos && (
        <>
          <section className={styles.kpis} aria-label="Resumen fiscal">
            <KpiCard
              label={mes ? `IVA · ${nombreMes(mes.periodo)}` : `IVA ${anio}`}
              value={!mes ? "Sin datos" : mes.aPagar > 0 ? formatMoney(mes.aPagar) : formatMoney(mes.saldoTecnicoSiguiente + mes.saldoLibreSiguiente)}
              detail={!mes ? `Importá los comprobantes de ${anio} de ARCA` : mes.aPagar > 0 ? "Saldo a pagar estimado" : "Saldo a favor"}
              tone={!mes ? "neutral" : mes.aPagar > 0 ? "negative" : "positive"}
              icon={<Landmark size={16} />}
              to="/impuestos"
            />
            <KpiCard
              label={`Ganancias ${datos.iva.anio}`}
              value={g?.saldo === null || !g ? "Faltan datos" : formatMoney(Math.abs(g.saldo))}
              detail={g?.saldo === null || !g ? "Escala y deducciones del año" : g.saldo > 0 ? `A pagar · impuesto ${formatMoney(g.impuesto ?? 0)}` : "A favor"}
              tone={g?.saldo === null || !g ? "warning" : g.saldo > 0 ? "negative" : "positive"}
              icon={<Scale size={16} />}
              to="/impuestos?ver=ganancias"
            />
            <KpiCard label={`Retenciones ${datos.iva.anio}`} value={formatMoney(datos.retencionesAnio)} detail="Sufridas en cobros · saldo a favor" tone="info" icon={<ReceiptText size={16} />} to="/cobros" />
            <KpiCard label="Facturas por cobrar" value={formatMoney(porCobrar)} detail={`${datos.facturas.length} ${datos.facturas.length === 1 ? "factura con saldo" : "facturas con saldo"}`} tone={datos.facturas.length ? "warning" : "positive"} icon={<CreditCard size={16} />} to="/cobros" />
          </section>

          <div className={styles.columnas}>
            <Card title="Pendientes" subtitle="Lo que conviene revisar para que los números den bien.">
              {pendientes.length === 0 ? (
                <p className={styles.ok}>No hay pendientes. Todo está al día.</p>
              ) : (
                <ul className={styles.pendientes}>
                  {pendientes.map((p) => (
                    <li key={p.texto}>
                      <span><AlertTriangle size={14} aria-hidden="true" /> {p.texto}</span>
                      <Button variant="ghost" size="sm" onClick={() => navigate(p.ir)}>{p.accion}</Button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card flush title={`Últimas compras de ${anio}`} actions={<Button variant="ghost" size="sm" onClick={() => navigate("/compras")}>Ver todas</Button>}>
              {datos.compras.length === 0 ? (
                <div className={styles.padded}><p className={styles.ok}>No hay compras de {anio}. Importá «Mis Comprobantes Recibidos» de ARCA.</p></div>
              ) : (
                <Table caption="Últimas compras" minWidth={480} columns={[{ label: "Fecha" }, { label: "Proveedor" }, { label: "Total", align: "right" }]}>
                  {datos.compras.slice(0, 6).map((c) => (
                    <tr key={c._id}>
                      <td data-label="Fecha">{formatDate(c.fecha)}</td>
                      <td data-label="Proveedor"><div className={cell.stack}><span>{c.proveedorNombre}</span><small>{c.tipo}</small></div></td>
                      <td data-label="Total" className={`${cell.right} ${cell.strong}`}>{formatMoney(c.notaCredito ? -c.total : c.total, 2)}</td>
                    </tr>
                  ))}
                </Table>
              )}
            </Card>
          </div>

          <Card title="Accesos" subtitle="Todo lo del contador está en este menú; las pantallas del dueño no se muestran.">
            <div className={styles.acciones}>
              <button type="button" className={styles.accion} onClick={() => navigate("/compras")}><ShoppingCart size={20} /><span>Compras e IVA<small>Compras, ventas según ARCA, proveedores</small></span></button>
              <button type="button" className={styles.accion} onClick={() => navigate("/facturacion")}><ReceiptText size={20} /><span>Facturas<small>Facturas emitidas del sistema</small></span></button>
              <button type="button" className={styles.accion} onClick={() => navigate("/cobros")}><CreditCard size={20} /><span>Cobros y retenciones<small>Órdenes de pago y certificados</small></span></button>
              <button type="button" className={styles.accion} onClick={() => navigate("/impuestos?ver=reportes")}><FileSpreadsheet size={20} /><span>Reportes en Excel<small>Libros IVA, retenciones y Ganancias</small></span></button>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
