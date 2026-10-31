import { useEffect, useMemo, useState } from "react";
import { Button, ErrorMessage, FileField, Modal, StatusBadge, Table, Tabs, cell, useFeedback } from "../ui";
import type { FilaArca, PlanArca } from "../../types/Compra";
import { analizarArca, importarArca } from "../../services/CompraService";
import { getErrorMessage } from "../../utils/errors";
import { formatDate, formatMoney } from "../../utils/format";
import styles from "./Compras.module.css";

interface Props {
  open: boolean;
  onClose: () => void;
  onImported: (tipo: PlanArca["tipoArchivo"], anios: number[]) => void;
}

type Vista = "nuevo" | "existe" | "error";
const ETIQUETA: Record<Vista, string> = { nuevo: "Nuevos", existe: "Ya cargados", error: "Con errores" };

const signo = (f: FilaArca, n: number) => (f.notaCredito ? -n : n);

export default function ModalImportarArca({ open, onClose, onImported }: Props) {
  const { notify } = useFeedback();
  const [archivo, setArchivo] = useState<File | null>(null);
  const [plan, setPlan] = useState<PlanArca | null>(null);
  const [vista, setVista] = useState<Vista>("nuevo");
  const [error, setError] = useState("");
  const [trabajando, setTrabajando] = useState<"" | "analizando" | "importando">("");

  useEffect(() => {
    if (!open) return;
    setArchivo(null);
    setPlan(null);
    setError("");
    setVista("nuevo");
  }, [open]);

  const elegir = async (file: File | null) => {
    setArchivo(file);
    setPlan(null);
    setError("");
    if (!file) return;
    setTrabajando("analizando");
    try {
      const p = await analizarArca(file);
      setPlan(p);
      setVista(p.resumen.nuevos ? "nuevo" : p.resumen.errores ? "error" : "existe");
    } catch (e) {
      setError(getErrorMessage(e, "No se pudo leer el archivo."));
    } finally {
      setTrabajando("");
    }
  };

  const confirmar = async () => {
    if (!archivo || !plan) return;
    setTrabajando("importando");
    setError("");
    try {
      const { resultado } = await importarArca(archivo);
      const creados = resultado?.creados ?? 0;
      notify({
        type: "success",
        title: `${creados} ${creados === 1 ? "comprobante importado" : "comprobantes importados"}`,
        message: resultado?.proveedoresCreados ? `Se agregaron ${resultado.proveedoresCreados} proveedores.` : undefined,
      });
      onImported(plan.tipoArchivo, plan.anios ?? []);
    } catch (e) {
      setError(getErrorMessage(e, "No se pudo importar. No se guardó nada."));
    } finally {
      setTrabajando("");
    }
  };

  const filas = useMemo(() => (plan ? plan.filas.filter((f) => f.estado === vista) : []), [plan, vista]);
  const recibidos = plan?.tipoArchivo === "recibidos";
  const r = plan?.resumen;

  return (
    <Modal
      open={open}
      size="lg"
      locked={trabajando === "importando"}
      title="Importar comprobantes de ARCA"
      description="ARCA → Mis Comprobantes → Recibidos (compras) o Emitidos (ventas) → Exportar a Excel. Primero se muestra una vista previa; no se guarda nada hasta que confirmes."
      onClose={onClose}
      footer={(requestClose) => (
        <>
          <Button variant="secondary" onClick={requestClose} disabled={trabajando === "importando"}>Cancelar</Button>
          <Button onClick={() => void confirmar()} loading={trabajando === "importando"} disabled={!plan || !r?.nuevos || trabajando !== ""}>
            {r?.nuevos ? `Importar ${r.nuevos} ${r.nuevos === 1 ? "comprobante" : "comprobantes"}` : "Importar"}
          </Button>
        </>
      )}
    >
      <div className={styles.importar}>
        <FileField
          label="Archivo de ARCA (.xlsx)"
          file={archivo}
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          placeholder={trabajando === "analizando" ? "Analizando…" : "Elegir «Mis Comprobantes Recibidos/Emitidos»"}
          onChange={(f) => void elegir(f)}
          hint="Los importes se toman tal cual figuran en ARCA. Los comprobantes que ya están cargados no se repiten."
        />
        {error && <ErrorMessage>{error}</ErrorMessage>}
        {plan && r && (
          <>
            <div className={styles.planCabecera}>
              <strong>{recibidos ? "Comprobantes recibidos (compras)" : "Comprobantes emitidos (ventas)"}</strong>
              {plan.cuitArchivo && <span>CUIT {plan.cuitArchivo}</span>}
              {plan.desde && <span>{plan.anios.length === 1 ? `Año ${plan.anios[0]}` : `Años ${plan.anios.join(", ")}`} · del {formatDate(plan.desde)} al {formatDate(plan.hasta)}</span>}
            </div>
            {plan.advertencias.map((a) => <p key={a} className={styles.aviso}>{a}</p>)}
            <dl className={styles.resumen}>
              <div><dt>Nuevos</dt><dd>{r.nuevos}</dd></div>
              <div><dt>Ya cargados</dt><dd>{r.existentes}</dd></div>
              <div><dt>Con errores</dt><dd>{r.errores}</dd></div>
              {recibidos ? <div><dt>Proveedores nuevos</dt><dd>{r.proveedoresNuevos}</dd></div> : <div><dt>Vinculados a facturas</dt><dd>{r.vinculadas}</dd></div>}
              <div><dt>Neto gravado</dt><dd>{formatMoney(r.netoNuevo, 2)}</dd></div>
              <div><dt>{recibidos ? "IVA crédito fiscal" : "IVA débito fiscal"}</dt><dd>{formatMoney(recibidos ? r.creditoFiscalNuevo : r.ivaNuevo, 2)}</dd></div>
              {recibidos && <div><dt>Otros tributos</dt><dd>{formatMoney(r.otrosTributosNuevo, 2)}</dd></div>}
              <div><dt>Total</dt><dd>{formatMoney(r.totalNuevo, 2)}</dd></div>
            </dl>
            {recibidos && r.otrosTributosNuevo !== 0 && (
              <p className={styles.nota}>ARCA no separa si los «otros tributos» son percepciones de IVA o de IIBB. Después de importar, clasificalos en cada compra (quedan como «sin clasificar»).</p>
            )}
            {plan.filas.some((f) => f.estado === "nuevo" && f.advertencia) && (
              <p className={styles.aviso}>{plan.filas.filter((f) => f.estado === "nuevo" && f.advertencia).length} comprobantes nuevos tienen un aviso (se importan igual, tal como figuran en ARCA). Están marcados en la lista.</p>
            )}
            <p className={styles.nota}>Las notas de crédito restan. Las facturas B y C no dan crédito fiscal de IVA.</p>
            <Tabs<Vista>
              label="Comprobantes del archivo"
              tabs={(["nuevo", "existe", "error"] as Vista[]).map((v) => ({ id: v, label: ETIQUETA[v], count: plan.filas.filter((f) => f.estado === v).length }))}
              active={vista}
              onChange={setVista}
            />
            {filas.length === 0 ? (
              <p className={styles.nota}>No hay comprobantes en esta lista.</p>
            ) : (
              <div className={styles.tablaPlan}>
                <Table
                  caption="Vista previa"
                  minWidth={760}
                  columns={[{ label: "Fecha" }, { label: "Comprobante" }, { label: recibidos ? "Proveedor" : "Cliente" }, { label: "IVA", align: "right" }, { label: "Total", align: "right" }, { label: "Detalle" }]}
                >
                  {filas.slice(0, 300).map((f) => (
                    <tr key={f.fila}>
                      <td data-label="Fecha">{formatDate(f.fecha)}</td>
                      <td data-label="Comprobante">
                        <div className={cell.stack}>
                          <span>{f.tipo}</span>
                          <small className={styles.mono}>{String(f.puntoVenta).padStart(5, "0")}-{String(f.numero).padStart(8, "0")}</small>
                        </div>
                      </td>
                      <td data-label={recibidos ? "Proveedor" : "Cliente"}>
                        <div className={cell.stack}><span>{f.nombre}</span><small>{f.cuit}</small></div>
                      </td>
                      <td data-label="IVA" className={cell.right}>{formatMoney(signo(f, f.totalIva), 2)}</td>
                      <td data-label="Total" className={`${cell.right} ${cell.strong}`}>{formatMoney(signo(f, f.total), 2)}</td>
                      <td data-label="Detalle">
                        {f.estado === "error" ? <span className={styles.errorTexto}>{f.motivo}</span>
                          : f.advertencia ? <span className={styles.avisoTexto}>{f.advertencia}</span>
                          : f.facturaNumero ? <StatusBadge tone="info" status={`Factura ${f.facturaNumero}`} />
                          : f.estado === "existe" ? <span className={styles.muted}>Ya está cargado</span>
                          : f.letra && !["A", "M"].includes(f.letra) ? <span className={styles.muted}>Sin crédito fiscal</span> : null}
                      </td>
                    </tr>
                  ))}
                </Table>
                {filas.length > 300 && <p className={styles.nota}>Se muestran los primeros 300 de {filas.length}.</p>}
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
