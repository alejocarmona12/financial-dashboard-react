import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FileText, Pencil, Plus, Trash2 } from "lucide-react";
import styles from "./ModalDetalleOrden.module.css";
import type { Orden } from "../../types/Orden";
import type { ExpedienteOC } from "../../types/OrdenWorkflow";
import {
  abrirDocumentoOrden,
  crearFacturaOC,
  crearTrabajo,
  eliminarTrabajo,
  obtenerExpediente,
} from "../../services/OrdenService";
import { AYUDA_ENLACE_CORREO, Button, EmptyState, EnlaceCorreo, ErrorMessage, Modal, Skeleton, StatusBadge, Table, Tabs, TextField, cell, layout, useFeedback } from "../ui";
import { formatDate, formatMoney, formatNumber, todayInputValue } from "../../utils/format";
import { getErrorMessage } from "../../utils/errors";
import { puedeEditar } from "../../utils/permisos";

interface Props {
  open: boolean;
  orden: Orden | null;
  onClose: () => void;
  onEditar?: (orden: Orden) => void;
  /** Se llama después de cada cambio para refrescar el listado de órdenes. */
  onChanged?: () => void;
}

type Tab = "resumen" | "trabajos" | "facturas" | "cobros" | "retenciones";

const trabajoInicial = { tipoTrabajo: "Laterales", cantidadPlantas: 0, precioUnitario: 0, alicuotaIva: 10.5, laterales: 0, techo: 0, observaciones: "" };

const numberValue = (value: number) => (value === 0 ? "" : value);

export default function ModalDetalleOrden({ open, orden, onClose, onEditar, onChanged }: Props) {
  const editarOrden = puedeEditar("ordenes");
  const navigate = useNavigate();
  const irACobros = (ruta: string) => {
    onClose();
    navigate(ruta);
  };
  const { notify, confirm } = useFeedback();
  const [tab, setTab] = useState<Tab>("resumen");
  const [expediente, setExpediente] = useState<ExpedienteOC | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [trabajo, setTrabajo] = useState(trabajoInicial);
  const [factura, setFactura] = useState({ numero: "", fecha: todayInputValue(), enlaceCorreo: "" });

  const refresh = useCallback(async () => {
    if (!orden?._id) return;
    setLoading(true);
    setError("");
    try {
      setExpediente(await obtenerExpediente(orden._id));
    } catch (requestError) {
      setError(getErrorMessage(requestError, "No se pudo cargar el expediente de esta orden."));
    } finally {
      setLoading(false);
    }
  }, [orden?._id]);

  useEffect(() => {
    if (open) {
      setTab("resumen");
      setExpediente(null);
      setFormError("");
      setTrabajo(trabajoInicial);
      setFactura({ numero: "", fecha: todayInputValue(), enlaceCorreo: "" });
      void refresh();
    }
  }, [open, refresh]);

  useEffect(() => setFormError(""), [tab]);

  const netoPrevisto = trabajo.cantidadPlantas * trabajo.precioUnitario;
  const ivaPrevisto = (netoPrevisto * trabajo.alicuotaIva) / 100;

  const run = async (action: () => Promise<unknown>, success: string, reset?: () => void) => {
    setFormError("");
    setSaving(true);
    try {
      await action();
      // Primero se actualizan los datos y recién después se vacía el formulario,
      // para que el registro nuevo aparezca en la lista al mismo tiempo.
      await refresh();
      reset?.();
      notify({ type: "success", title: success });
      onChanged?.();
    } catch (requestError) {
      setFormError(getErrorMessage(requestError, "No se pudo guardar. Revisá los datos ingresados."));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (title: string, action: () => Promise<unknown>, success: string) => {
    if (!(await confirm({ title, message: "Esta acción no se puede deshacer.", confirmLabel: "Eliminar", tone: "danger" }))) return;
    try {
      await action();
      notify({ type: "success", title: success });
      await refresh();
      onChanged?.();
    } catch (requestError) {
      notify({ type: "error", title: "No se pudo eliminar", message: getErrorMessage(requestError, "Intentá de nuevo.") });
    }
  };

  const data = expediente;
  const tabs = useMemo(
    () => [
      { id: "resumen" as const, label: "Resumen" },
      { id: "trabajos" as const, label: "Trabajos", count: data?.trabajos.length },
      { id: "facturas" as const, label: "Facturas", count: data?.facturas.length },
      { id: "cobros" as const, label: "Cobros", count: data?.cobros.length },
      { id: "retenciones" as const, label: "Retenciones", count: data?.retenciones.length },
    ],
    [data]
  );

  if (!orden) return null;
  const ordenId = orden._id!;

  return (
    <Modal
      open={open}
      size="lg"
      title={`Orden ${orden.numero}`}
      description={[orden.cliente, orden.finca].filter(Boolean).join(" · ")}
      onClose={onClose}
      footer={
        <>
          {typeof orden.archivo === "string" && orden.archivo && (
            <Button variant="secondary" icon={<FileText size={16} />} onClick={() => void abrirDocumentoOrden(ordenId, "archivo").catch(() => notify({ type: "error", title: "No se pudo abrir el PDF" }))}>
              Ver PDF de la OC
            </Button>
          )}
          {onEditar && <Button variant="secondary" icon={<Pencil size={16} />} onClick={() => onEditar(orden)}>Editar datos</Button>}
          <Button onClick={onClose}>Cerrar</Button>
        </>
      }
    >
      <Tabs tabs={tabs} active={tab} onChange={setTab} label="Secciones del expediente" />

      {loading && !data ? (
        <Skeleton lines={5} label="Cargando expediente…" />
      ) : error ? (
        <ErrorMessage>{error}</ErrorMessage>
      ) : !data ? null : (
        <div className={styles.body}>
          {formError && <ErrorMessage>{formError}</ErrorMessage>}

          {tab === "resumen" && (
            <>
              <dl className={styles.summary}>
                <div><dt>Estado</dt><dd><StatusBadge status={data.orden.estado} /></dd></div>
                <div><dt>Fecha</dt><dd>{formatDate(data.orden.fecha)}</dd></div>
                <div><dt>Cliente</dt><dd>{data.orden.cliente}</dd></div>
                <div><dt>Finca</dt><dd>{data.orden.finca || "Sin especificar"}</dd></div>
              </dl>
              <div className={styles.money}>
                <div><span>Neto</span><strong>{data.resumen.tieneTrabajos === false ? "—" : formatMoney(data.resumen.neto, 2)}</strong></div>
                <div><span>IVA</span><strong>{data.resumen.tieneTrabajos === false ? "—" : formatMoney(data.resumen.iva, 2)}</strong></div>
                <div className={styles.moneyTotal}><span>Total de la orden</span><strong>{data.orden.total > 0 ? formatMoney(data.orden.total, 2) : "Sin importe"}</strong></div>
              </div>
              {data.resumen.tieneTrabajos === false && (
                <p className={styles.note}>Esta orden todavía no tiene trabajos cargados: el total es el que se ingresó al crearla. Agregá los trabajos para calcular neto e IVA y poder emitir la factura.</p>
              )}
              {data.orden.descripcion && <p className={styles.description}>{data.orden.descripcion}</p>}
              {data.orden.enlaceCorreo && <p className={styles.description}><EnlaceCorreo url={data.orden.enlaceCorreo} documento={`la OC ${data.orden.numero}`} texto="Ver el correo con el PDF de la OC" /></p>}
            </>
          )}

          {tab === "trabajos" && (
            <>
              {editarOrden && <form className={layout.formSection} onSubmit={(e) => { e.preventDefault(); void run(() => crearTrabajo(ordenId, trabajo), "Trabajo agregado", () => setTrabajo(trabajoInicial)); }}>
                <h3 className={layout.formSectionTitle}>Agregar trabajo</h3>
                <div className={layout.formGrid}>
                  <TextField label="Tipo de labor" required value={trabajo.tipoTrabajo} onChange={(e) => setTrabajo({ ...trabajo, tipoTrabajo: e.target.value })} placeholder="Laterales, Techo, Laterales FD…" />
                  <TextField label="Cantidad de plantas" required type="number" min="0" value={numberValue(trabajo.cantidadPlantas)} onChange={(e) => setTrabajo({ ...trabajo, cantidadPlantas: Number(e.target.value) })} />
                  <TextField label="Precio unitario" required type="number" min="0" step="0.01" value={numberValue(trabajo.precioUnitario)} onChange={(e) => setTrabajo({ ...trabajo, precioUnitario: Number(e.target.value) })} />
                  <TextField label="Alícuota IVA (%)" type="number" min="0" step="0.01" value={trabajo.alicuotaIva} onChange={(e) => setTrabajo({ ...trabajo, alicuotaIva: Number(e.target.value) })} />
                  <div className={layout.formFull}>
                    <TextField label="Observaciones" value={trabajo.observaciones} onChange={(e) => setTrabajo({ ...trabajo, observaciones: e.target.value })} placeholder="Ej. 1ra quincena de julio" />
                  </div>
                </div>
                <div className={layout.statLine}>
                  <span>Neto <strong>{formatMoney(netoPrevisto, 2)}</strong></span>
                  <span>IVA <strong>{formatMoney(ivaPrevisto, 2)}</strong></span>
                  <span>Total <strong>{formatMoney(netoPrevisto + ivaPrevisto, 2)}</strong></span>
                </div>
                <div className={layout.formActions}><Button type="submit" icon={<Plus size={16} />} loading={saving}>Agregar trabajo</Button></div>
              </form>}
              {data.trabajos.length === 0 ? (
                <EmptyState title="Sin trabajos cargados" description="Los trabajos determinan el neto, el IVA y el total de la orden." />
              ) : (
                <Table caption="Trabajos de la orden" minWidth={680} columns={[{ label: "Labor" }, { label: "Plantas", align: "right" }, { label: "Precio", align: "right" }, { label: "Neto", align: "right" }, { label: "IVA", align: "right" }, { label: "Total", align: "right" }, { label: "Acciones", srOnly: true }]}>
                  {data.trabajos.map((item) => (
                    <tr key={item._id}>
                      <td data-label="Labor"><span className={cell.stack}><span>{item.tipoTrabajo}</span>{item.observaciones && <small>{item.observaciones}</small>}</span></td>
                      <td data-label="Plantas" className={cell.right}>{formatNumber(item.cantidadPlantas)}</td>
                      <td data-label="Precio" className={cell.right}>{formatMoney(item.precioUnitario, 2)}</td>
                      <td data-label="Neto" className={cell.right}>{formatMoney(item.neto, 2)}</td>
                      <td data-label={`IVA ${item.alicuotaIva}%`} className={cell.right}>{formatMoney(item.iva, 2)}</td>
                      <td data-label="Total" className={`${cell.right} ${cell.strong}`}>{formatMoney(item.total, 2)}</td>
                      <td data-label=""><div className={cell.actions}>{editarOrden && <Button variant="ghost" size="sm" iconOnly icon={<Trash2 size={16} />} aria-label={`Eliminar trabajo ${item.tipoTrabajo}`} onClick={() => void remove(`¿Eliminar el trabajo "${item.tipoTrabajo}"?`, () => eliminarTrabajo(ordenId, item._id), "Trabajo eliminado")} />}</div></td>
                    </tr>
                  ))}
                </Table>
              )}
            </>
          )}

          {tab === "facturas" && (
            <>
              {editarOrden && <form className={layout.formSection} onSubmit={(e) => { e.preventDefault(); void run(() => crearFacturaOC(ordenId, factura), "Factura emitida", () => setFactura({ numero: "", fecha: todayInputValue(), enlaceCorreo: "" })); }}>
                <h3 className={layout.formSectionTitle}>Registrar factura emitida</h3>
                <div className={layout.formGrid}>
                  <TextField label="N.º de factura" required value={factura.numero} onChange={(e) => setFactura({ ...factura, numero: e.target.value })} placeholder="A-00003-00000391" />
                  <TextField label="Fecha" required type="date" value={factura.fecha} onChange={(e) => setFactura({ ...factura, fecha: e.target.value })} />
                  <TextField label="Link al correo con el PDF" type="url" inputMode="url" placeholder="https://mail.google.com/…" value={factura.enlaceCorreo} onChange={(e) => setFactura({ ...factura, enlaceCorreo: e.target.value })} hint={AYUDA_ENLACE_CORREO} />
                </div>
                <div className={layout.statLine}>
                  <span>Se factura el total de los trabajos: <strong>{data.resumen.tieneTrabajos === false ? "sin trabajos cargados" : formatMoney(data.resumen.total, 2)}</strong></span>
                </div>
                <div className={layout.formActions}><Button type="submit" icon={<Plus size={16} />} loading={saving} disabled={data.resumen.tieneTrabajos === false}>Registrar factura</Button></div>
              </form>}
              {data.facturas.length === 0 ? (
                <EmptyState title="Sin facturas registradas" description="Cuando registres la factura, la orden pasa a estado Facturada." />
              ) : (
                <Table caption="Facturas de la orden" minWidth={620} columns={[{ label: "Número" }, { label: "Fecha" }, { label: "Neto", align: "right" }, { label: "IVA", align: "right" }, { label: "Total", align: "right" }, { label: "Estado" }, { label: "Correo", srOnly: true }]}>
                  {data.facturas.map((item) => (
                    <tr key={item._id}>
                      <td data-label="Número" className={cell.mono}>{item.numero}</td>
                      <td data-label="Fecha" className={cell.muted}>{formatDate(item.fecha)}</td>
                      <td data-label="Neto" className={cell.right}>{formatMoney(item.neto, 2)}</td>
                      <td data-label="IVA" className={cell.right}>{formatMoney(item.iva, 2)}</td>
                      <td data-label="Total" className={`${cell.right} ${cell.strong}`}>{formatMoney(item.total, 2)}</td>
                      <td data-label="Estado"><StatusBadge status={item.estado} /></td>
                      <td data-label=""><div className={cell.actions}><EnlaceCorreo url={item.enlaceCorreo} documento={`la factura ${item.numero}`} /></div></td>
                    </tr>
                  ))}
                </Table>
              )}
            </>
          )}

          {tab === "cobros" && (
            <>
              <div className={styles.aviso}>
                <span>Los cobros se registran en el módulo <strong>Cobros</strong>: una orden de pago puede pagar varias facturas y cada retención descuenta de la transferencia.</span>
                {data.facturas.length > 0 ? (
                  <Button size="sm" icon={<Plus size={16} />} onClick={() => irACobros(`/cobros?nuevo=1&factura=${data.facturas[0]._id}`)}>Registrar cobro</Button>
                ) : (
                  <Button size="sm" variant="secondary" onClick={() => setTab("facturas")}>Primero, una factura</Button>
                )}
              </div>
              {data.cobros.length === 0 ? (
                <EmptyState title="Sin cobros registrados" description="Cuando el cliente pague, registrá la orden de pago en Cobros." />
              ) : (
                <Table caption="Cobros de la orden" minWidth={640} columns={[{ label: "Orden de pago" }, { label: "Fecha" }, { label: "Bruto", align: "right" }, { label: "Descuentos", align: "right" }, { label: "Transferencia", align: "right" }, { label: "Estado" }, { label: "Acciones", srOnly: true }]}>
                  {data.cobros.map((item) => (
                    <tr key={item._id}>
                      <td data-label="Orden de pago" className={cell.mono}>{item.numeroOrdenPago}</td>
                      <td data-label="Fecha" className={cell.muted}>{formatDate(item.fecha)}</td>
                      <td data-label="Bruto" className={cell.right}>{formatMoney(item.importeBruto, 2)}</td>
                      <td data-label="Descuentos" className={cell.right}>{formatMoney(item.totalDescuentos, 2)}</td>
                      <td data-label="Transferencia" className={`${cell.right} ${cell.strong}`}>{formatMoney(item.netoCobrado, 2)}</td>
                      <td data-label="Estado"><StatusBadge status={item.estado} /></td>
                      <td data-label=""><div className={cell.actions}><EnlaceCorreo url={item.enlaceCorreo} documento={`la orden de pago ${item.numeroOrdenPago}`} /><Button variant="ghost" size="sm" iconOnly icon={<Pencil size={16} />} aria-label={`Ver cobro ${item.numeroOrdenPago} en Cobros`} title="Ver en Cobros" onClick={() => irACobros(`/cobros?open=${item._id}`)} /></div></td>
                    </tr>
                  ))}
                </Table>
              )}
            </>
          )}

          {tab === "retenciones" && (
            <>
              <div className={styles.aviso}>
                <span>Las retenciones se cargan dentro de cada orden de pago, en <strong>Cobros</strong>. Son saldo a favor, no gasto.</span>
              </div>
              {data.retenciones.length === 0 ? (
                <EmptyState title="Sin retenciones" description="Aparecen acá cuando una orden de pago de esta orden tiene retenciones." />
              ) : (
                <Table caption="Retenciones de la orden" minWidth={560} columns={[{ label: "Impuesto" }, { label: "Certificado" }, { label: "Fecha" }, { label: "Importe", align: "right" }]}>
                  {data.retenciones.map((item) => (
                    <tr key={item._id}>
                      <td data-label="Impuesto">{item.tipo}</td>
                      <td data-label="Certificado" className={item.certificado ? cell.mono : cell.muted}>{item.certificado || "Sin certificado"}</td>
                      <td data-label="Fecha" className={cell.muted}>{formatDate(item.fecha)}</td>
                      <td data-label="Importe" className={`${cell.right} ${cell.strong}`}>{formatMoney(item.importe, 2)}</td>
                    </tr>
                  ))}
                </Table>
              )}
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
