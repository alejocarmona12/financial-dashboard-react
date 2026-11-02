import { useCallback, useEffect, useMemo, useState } from "react";
import { Calculator, Landmark, Pencil, Plus, RefreshCw, Scale, Trash2, TrendingUp, Tractor } from "lucide-react";
import { Button, Card, EmptyState, ErrorMessage, KpiCard, Skeleton, Table, cell, useFeedback } from "../ui";
import ModalDatosGanancias from "./ModalDatosGanancias";
import ModalBienUso from "./ModalBienUso";
import styles from "./Impuestos.module.css";
import type { BienAmortizable, ResultadoGanancias, SugerenciaBien } from "../../types/Impuestos";
import type { Maquina } from "../../types/Configuracion";
import { eliminarBien, obtenerGanancias } from "../../services/ImpuestoService";
import { listarCatalogo } from "../../services/ConfiguracionService";
import { getErrorMessage } from "../../utils/errors";
import { formatDate, formatMoney } from "../../utils/format";

export default function GananciasPanel({ anio, editar }: { anio: number; editar: boolean }) {
  const { notify, confirm } = useFeedback();
  const [datos, setDatos] = useState<ResultadoGanancias | null>(null);
  const [maquinas, setMaquinas] = useState<Maquina[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modalDatos, setModalDatos] = useState(false);
  const [modalBien, setModalBien] = useState<{ open: boolean; bien: BienAmortizable | null; sugerencia: SugerenciaBien | null }>({ open: false, bien: null, sugerencia: null });

  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      setDatos(await obtenerGanancias(anio));
    } catch (e) {
      setError(getErrorMessage(e, "No se pudo calcular Ganancias."));
    } finally {
      setLoading(false);
    }
  }, [anio]);

  useEffect(() => {
    void cargar();
  }, [cargar]);
  useEffect(() => {
    listarCatalogo<Maquina>("maquinas").then(setMaquinas).catch(() => setMaquinas([]));
  }, []);

  const nombreMaquina = useMemo(() => new Map(maquinas.map((m) => [m._id, m.nombre])), [maquinas]);

  const borrarBien = async (b: BienAmortizable) => {
    const ok = await confirm({ title: "¿Quitar este bien de uso?", message: `${b.descripcion}. Deja de amortizarse en todos los años.`, confirmLabel: "Quitar", tone: "danger" });
    if (!ok) return;
    try {
      await eliminarBien(b._id);
      notify({ type: "success", title: "Bien de uso quitado" });
      await cargar();
    } catch (e) {
      notify({ type: "error", title: "No se pudo quitar", message: getErrorMessage(e, "Intentá de nuevo.") });
    }
  };

  if (loading && !datos) return <Card><Skeleton lines={6} label="Calculando…" /></Card>;
  if (error) return (
    <Card>
      <ErrorMessage>{error}</ErrorMessage>
      <Button variant="secondary" icon={<RefreshCw size={16} />} onClick={() => void cargar()}>Reintentar</Button>
    </Card>
  );
  if (!datos) return null;

  const d = datos;
  const saldo = d.saldo;

  return (
    <>
      {editar && (
        <div className={styles.barra}>
          <Button variant="secondary" size="sm" icon={<Pencil size={16} />} onClick={() => setModalDatos(true)}>{d.periodo ? `Datos de ${anio} (escala y deducciones)` : `Cargar datos de ${anio}`}</Button>
        </div>
      )}
      {d.avisos.length > 0 && <ul className={styles.avisos}>{d.avisos.map((a) => <li key={a}>{a}</li>)}</ul>}

      <section className={styles.kpis} aria-label={`Resumen de Ganancias ${anio}`}>
        <KpiCard label="Ganancia neta de la actividad" value={formatMoney(d.gananciaNeta)} detail={`Ventas ${formatMoney(d.ventas.total)} − gastos ${formatMoney(d.gastosCompras.total + d.amortizaciones.total + d.otrosGastos + d.impuestoCheque.gasto)}`} tone="brand" icon={<TrendingUp size={16} />} />
        <KpiCard label="Impuesto estimado" value={d.impuesto === null ? "Falta la escala" : formatMoney(d.impuesto)} detail={d.alicuotaEfectiva !== null ? `${d.alicuotaEfectiva.toLocaleString("es-AR")} % de la ganancia neta` : `Base imponible ${formatMoney(d.baseImponible)}`} tone="warning" icon={<Calculator size={16} />} />
        <KpiCard label="Pagos a cuenta" value={formatMoney(d.pagosACuenta.total)} detail={`Retenciones ${formatMoney(d.pagosACuenta.retenciones)} · imp. al cheque ${formatMoney(d.pagosACuenta.impuestoCheque)} · anticipos ${formatMoney(d.pagosACuenta.anticipos)}`} tone="info" icon={<Scale size={16} />} />
        <KpiCard
          label="Saldo estimado"
          value={saldo === null ? "—" : formatMoney(Math.abs(saldo))}
          detail={saldo === null ? "Se calcula cuando esté la escala" : saldo > 0 ? "A pagar en la declaración anual" : "A favor"}
          tone={saldo === null ? "neutral" : saldo > 0 ? "negative" : "positive"}
          icon={<Landmark size={16} />}
        />
      </section>

      <div className={styles.detalle}>
        <Card title={`Cálculo ${anio}`} subtitle={anio === new Date().getFullYear() ? "Acumulado a la fecha." : "Año completo."}>
          <ul className={styles.cascada}>
            <li><span>Ventas netas (sin IVA)<small>{d.ventas.meses.some((m) => m.fuente === "facturas") ? "Algunos meses desde facturas del sistema" : "Comprobantes emitidos de ARCA"}</small></span><span>{formatMoney(d.ventas.total, 2)}</span></li>
            <li><span>− Gastos de compras (sin IVA computable)</span><span>{formatMoney(d.gastosCompras.total, 2)}</span></li>
            {d.gastosCompras.porDestino.map((g) => (
              <li key={g.destino} className={styles.sub}><span>{g.destino} · {g.cantidad} {g.cantidad === 1 ? "comprobante" : "comprobantes"}</span><span>{formatMoney(g.importe, 2)}</span></li>
            ))}
            <li><span>− Amortización de bienes de uso</span><span>{formatMoney(d.amortizaciones.total, 2)}</span></li>
            <li><span>− Otros gastos deducibles<small>Sueldos, cargas sociales, IIBB pagado… (los carga el contador)</small></span><span>{formatMoney(d.otrosGastos, 2)}</span></li>
            <li><span>− Impuesto al cheque no computable ({100 - d.impuestoCheque.porcentaje}%)<small>{d.impuestoCheque.cantidad ? `Del banco: ${formatMoney(d.impuestoCheque.total, 2)} en el año` : "Sin resúmenes del banco importados"}</small></span><span>{formatMoney(d.impuestoCheque.gasto, 2)}</span></li>
            <li className={styles.total}><span>Ganancia neta</span><span>{formatMoney(d.gananciaNeta, 2)}</span></li>
            <li><span>− Ganancia no imponible</span><span>{formatMoney(d.deducciones.gananciaNoImponible, 2)}</span></li>
            <li><span>− Deducción especial</span><span>{formatMoney(d.deducciones.deduccionEspecial, 2)}</span></li>
            <li><span>− Cargas de familia</span><span>{formatMoney(d.deducciones.cargasFamilia, 2)}</span></li>
            <li><span>− Deducciones generales</span><span>{formatMoney(d.deducciones.generales, 2)}</span></li>
            <li className={styles.total}><span>Ganancia sujeta a impuesto</span><span>{formatMoney(d.baseImponible, 2)}</span></li>
            <li className={styles.total}><span>Impuesto según escala del art. 94</span><span>{d.impuesto === null ? "Falta la escala" : formatMoney(d.impuesto, 2)}</span></li>
            <li><span>− Retenciones de Ganancias sufridas<small>{d.pagosACuenta.cantidadRetenciones} certificados en Cobros</small></span><span>{formatMoney(d.pagosACuenta.retenciones, 2)}</span></li>
            <li><span>− Impuesto al cheque a cuenta ({d.impuestoCheque.porcentaje}%)<small>Débitos {formatMoney(d.impuestoCheque.debitos)} · créditos {formatMoney(d.impuestoCheque.creditos)} (Banco)</small></span><span>{formatMoney(d.pagosACuenta.impuestoCheque, 2)}</span></li>
            <li><span>− Anticipos pagados</span><span>{formatMoney(d.pagosACuenta.anticipos, 2)}</span></li>
            <li><span>− Otros pagos a cuenta</span><span>{formatMoney(d.pagosACuenta.otros, 2)}</span></li>
            <li className={styles.total}><span>{saldo !== null && saldo < 0 ? "Saldo a favor" : "Saldo a pagar"}</span><span>{saldo === null ? "—" : formatMoney(Math.abs(saldo), 2)}</span></li>
          </ul>
          {d.baseAnticiposReferencia !== null && (
            <p className={styles.nota}>Referencia para los anticipos de {anio + 1}: impuesto menos retenciones y pagos a cuenta = {formatMoney(d.baseAnticiposReferencia, 2)}. Desde 2026 se ajusta por IPC: el contador calcula los importes exactos.</p>
          )}
        </Card>

        <div className={styles.lista}>
          {d.proyeccion && (
            <Card title="Si el resto del año sigue igual" subtitle={`Proyección lineal de ${d.proyeccion.meses} ${d.proyeccion.meses === 1 ? "mes" : "meses"} a 12. Solo orientativa.`}>
              <ul className={styles.pasos}>
                <li><span>Ventas netas del año</span><span>{formatMoney(d.proyeccion.ventasNetas)}</span></li>
                <li><span>Gastos de compras del año</span><span>{formatMoney(d.proyeccion.gastosCompras)}</span></li>
                <li><span>Ganancia neta</span><span>{formatMoney(d.proyeccion.gananciaNeta)}</span></li>
                <li className={styles.total}><span>Impuesto estimado del año</span><span>{d.proyeccion.impuesto === null ? "Falta la escala" : formatMoney(d.proyeccion.impuesto)}</span></li>
              </ul>
            </Card>
          )}
          <Card title="Qué baja el impuesto (dentro de la ley)">
            <ul className={styles.pasos}>
              <li><span>Cargar todas las compras de la actividad con factura (A, B o C): cada gasto respaldado baja la ganancia.</span></li>
              <li><span>Pedir factura A a proveedores inscriptos: además da crédito fiscal de IVA.</span></li>
              <li><span>Registrar las máquinas y equipos como bienes de uso: se amortizan todos los años de su vida útil.</span></li>
              <li><span>Que el contador cargue sueldos, cargas sociales, aportes, obra social y seguros deducibles.</span></li>
              <li><span>Asociar las retenciones de Ganancias de cada orden de pago: son pago a cuenta.</span></li>
            </ul>
          </Card>
        </div>
      </div>

      <Card flush title="Bienes de uso y amortizaciones" subtitle={`Cuota de ${anio}: ${formatMoney(d.amortizaciones.total, 2)}`}
        actions={editar ? <Button size="sm" icon={<Plus size={16} />} onClick={() => setModalBien({ open: true, bien: null, sugerencia: null })}>Agregar bien</Button> : undefined}>
        {d.sugerenciasBienes.length > 0 && (
          <div className={styles.padded}>
            <p className={styles.nota}>Compras marcadas como «Bien de uso» que todavía no se amortizan:</p>
            <ul className={styles.pasos}>
              {d.sugerenciasBienes.map((s) => (
                <li key={s.compraId}>
                  <span>{formatDate(s.fecha)} · {s.proveedor} · {s.comprobante} · {formatMoney(s.valorSugerido, 2)}</span>
                  {editar && <Button variant="ghost" size="sm" onClick={() => setModalBien({ open: true, bien: null, sugerencia: s })}>Amortizar</Button>}
                </li>
              ))}
            </ul>
          </div>
        )}
        {d.amortizaciones.bienes.length === 0 ? (
          <EmptyState icon={<Tractor size={22} />} title="No hay bienes de uso cargados" description="Cargá las máquinas y equipos con su valor de compra (sin IVA), la fecha y la vida útil que indique el contador." />
        ) : (
          <Table caption="Bienes de uso" minWidth={820} columns={[{ label: "Bien" }, { label: "Alta" }, { label: "Valor de origen", align: "right" }, { label: "Vida útil", align: "right" }, { label: `Cuota ${anio}`, align: "right" }, { label: "Valor residual", align: "right" }, { label: "Acciones", srOnly: true }]}>
            {d.amortizaciones.bienes.map((b) => (
              <tr key={b._id}>
                <td data-label="Bien"><div className={cell.stack}><span>{b.descripcion}</span>{b.maquinaId && <small>{nombreMaquina.get(b.maquinaId) ?? ""}</small>}{b.fechaBaja && <small>Baja {formatDate(b.fechaBaja)}</small>}</div></td>
                <td data-label="Alta">{formatDate(b.fechaAlta)}</td>
                <td data-label="Valor de origen" className={cell.right}>{formatMoney(b.valorOrigen, 2)}</td>
                <td data-label="Vida útil" className={cell.right}>{b.vidaUtilAnios} años</td>
                <td data-label={`Cuota ${anio}`} className={`${cell.right} ${cell.strong}`}>{formatMoney(b.cuota, 2)}</td>
                <td data-label="Valor residual" className={cell.right}>{formatMoney(b.residual, 2)}</td>
                <td data-label="">
                  {editar && <div className={cell.actions}>
                    <Button variant="ghost" size="sm" iconOnly icon={<Pencil size={16} />} aria-label={`Editar ${b.descripcion}`} title="Editar" onClick={() => setModalBien({ open: true, bien: b, sugerencia: null })} />
                    <Button variant="ghost" size="sm" iconOnly icon={<Trash2 size={16} />} aria-label={`Quitar ${b.descripcion}`} title="Quitar" onClick={() => void borrarBien(b)} />
                  </div>}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      <ModalDatosGanancias open={modalDatos} anio={anio} datos={d.periodo} onClose={() => setModalDatos(false)} onSaved={() => { setModalDatos(false); void cargar(); }} />
      <ModalBienUso open={modalBien.open} bien={modalBien.bien} sugerencia={modalBien.sugerencia} maquinas={maquinas} onClose={() => setModalBien({ open: false, bien: null, sugerencia: null })} onSaved={() => { setModalBien({ open: false, bien: null, sugerencia: null }); void cargar(); }} />
    </>
  );
}
