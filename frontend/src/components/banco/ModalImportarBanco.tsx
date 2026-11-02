import { useState } from "react";
import { Button, ErrorMessage, FileField, Modal, Table, cell, useFeedback } from "../ui";
import type { AnalisisResumen } from "../../types/Banco";
import { ETIQUETA_CATEGORIA } from "../../types/Banco";
import { analizarResumenBanco, importarResumenBanco } from "../../services/BancoService";
import { getErrorMessage } from "../../utils/errors";
import { formatDate, formatMoney } from "../../utils/format";
import styles from "./Banco.module.css";

interface Props {
  open: boolean;
  onClose: () => void;
  onImportado: () => void;
}

// Subir el PDF del banco: primero se muestra qué trae (vista previa) y después se importa.
export default function ModalImportarBanco({ open, onClose, onImportado }: Props) {
  const { notify } = useFeedback();
  const [archivo, setArchivo] = useState<File | null>(null);
  const [analisis, setAnalisis] = useState<AnalisisResumen | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [importando, setImportando] = useState(false);
  const [error, setError] = useState("");

  const cerrar = () => {
    setArchivo(null);
    setAnalisis(null);
    setError("");
    onClose();
  };

  const elegir = async (f: File | null) => {
    setArchivo(f);
    setAnalisis(null);
    setError("");
    if (!f) return;
    try {
      setLeyendo(true);
      setAnalisis(await analizarResumenBanco(f));
    } catch (e) {
      setError(getErrorMessage(e, "No se pudo leer el resumen."));
    } finally {
      setLeyendo(false);
    }
  };

  const importar = async () => {
    if (!archivo) return;
    try {
      setImportando(true);
      const r = await importarResumenBanco(archivo);
      const extras = [r.cobrosVinculados && `${r.cobrosVinculados} cobros cruzados`, r.cargasVinculadas && `${r.cargasVinculadas} cargas de combustible vinculadas`].filter(Boolean).join(" · ");
      notify({ type: "success", title: `${r.nuevos} movimientos importados`, message: [r.repetidos ? `${r.repetidos} ya estaban cargados` : "", extras].filter(Boolean).join(" · ") || undefined });
      onImportado();
      cerrar();
    } catch (e) {
      setError(getErrorMessage(e, "No se pudo importar el resumen."));
    } finally {
      setImportando(false);
    }
  };

  const puedeImportar = Boolean(analisis?.cuenta && analisis.nuevos > 0);

  return (
    <Modal
      open={open}
      title="Importar resumen del banco"
      description="Banco Macro → Cuentas → Últimos movimientos → descargá el PDF. Podés subir resúmenes que se superpongan: los movimientos repetidos no se duplican."
      onClose={cerrar}
      size="lg"
      locked={importando}
      footer={(requestClose) => (
        <>
          <Button variant="secondary" onClick={requestClose} disabled={importando}>Cancelar</Button>
          <Button onClick={() => void importar()} loading={importando} disabled={!puedeImportar}>
            {analisis && analisis.nuevos > 0 ? `Importar ${analisis.nuevos} movimientos` : "Importar"}
          </Button>
        </>
      )}
    >
      <div className={styles.modal}>
        <FileField label="Resumen en PDF" file={archivo} onChange={(f) => void elegir(f)} placeholder="Elegir PDF del banco" />
        {leyendo && <p className={styles.nota}>Leyendo el resumen…</p>}
        {error && <ErrorMessage>{error}</ErrorMessage>}
        {analisis && (
          <>
            <dl className={styles.datos}>
              <div><dt>Cuenta</dt><dd>{analisis.cuenta?.descripcion ?? `${analisis.banco} ${analisis.numeroCuenta} (no cargada)`}</dd></div>
              <div><dt>Titular</dt><dd>{analisis.titular || "—"}</dd></div>
              <div><dt>Período</dt><dd>{formatDate(analisis.desde)} al {formatDate(analisis.hasta)}</dd></div>
              <div><dt>Movimientos</dt><dd>{analisis.total} · <strong>{analisis.nuevos} nuevos</strong>{analisis.repetidos ? ` · ${analisis.repetidos} ya cargados` : ""}</dd></div>
            </dl>
            {analisis.avisos.length > 0 && (
              <ul className={styles.avisos}>{analisis.avisos.map((a) => <li key={a}>{a}</li>)}</ul>
            )}
            {analisis.nuevos > 0 ? (
              <Table caption="Movimientos nuevos por tipo" minWidth={420} columns={[{ label: "Tipo" }, { label: "Cantidad", align: "right" }, { label: "Importe", align: "right" }]}>
                {analisis.porCategoria.map((c) => (
                  <tr key={c.categoria}>
                    <td data-label="Tipo">{ETIQUETA_CATEGORIA[c.categoria]}</td>
                    <td data-label="Cantidad" className={cell.right}>{c.cantidad}</td>
                    <td data-label="Importe" className={`${cell.right} ${c.importe < 0 ? styles.negativo : styles.positivo}`}>{formatMoney(c.importe, 2)}</td>
                  </tr>
                ))}
              </Table>
            ) : (
              <p className={styles.nota}>Todos los movimientos de este resumen ya estaban importados.</p>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
