import { useState } from "react";
import { Download, FileSpreadsheet } from "lucide-react";
import { Button, Card, useFeedback } from "../ui";
import { descargarLibroContador } from "../../services/ImpuestoService";
import { getErrorMessage } from "../../utils/errors";
import styles from "./Impuestos.module.css";

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

const HOJAS = [
  { nombre: "Resumen IVA", detalle: "Débito, crédito, saldos a favor y saldo a pagar de cada mes, con la base de IIBB y las retenciones." },
  { nombre: "IVA Ventas", detalle: "Libro de ventas con neto e IVA por alícuota, CAE y totales (las notas de crédito en negativo)." },
  { nombre: "IVA Compras", detalle: "Libro de compras con percepciones, crédito fiscal computable y destino de cada gasto." },
  { nombre: "Retenciones", detalle: "Certificados sufridos por impuesto, cliente, orden de pago y factura." },
  { nombre: "Ganancias y Bienes de uso", detalle: "Estimación anual y amortizaciones (solo en el archivo del año completo)." },
];

/** Descarga del libro en Excel para el contador. */
export default function ReportesPanel({ anio }: { anio: number }) {
  const { notify } = useFeedback();
  const [mes, setMes] = useState("");
  const [descargando, setDescargando] = useState(false);

  const descargar = async () => {
    setDescargando(true);
    try {
      const nombre = await descargarLibroContador(anio, mes ? Number(mes) : undefined);
      notify({ type: "success", title: "Excel descargado", message: nombre });
    } catch (e) {
      notify({ type: "error", title: "No se pudo generar el Excel", message: getErrorMessage(e, "Intentá de nuevo.") });
    } finally {
      setDescargando(false);
    }
  };

  return (
    <div className={styles.detalle}>
      <Card title={<span className={styles.tituloIcono}><FileSpreadsheet size={18} />Libro para el contador</span>} subtitle="Un archivo de Excel con una hoja por tema, listo para trabajar o mandar por mail.">
        <div className={styles.lista}>
          <label className={styles.anio}>Período
            <select value={mes} onChange={(e) => setMes(e.target.value)}>
              <option value="">Año {anio} completo</option>
              {MESES.map((m, i) => <option key={m} value={i + 1}>{m} {anio}</option>)}
            </select>
          </label>
          <div><Button icon={<Download size={18} />} loading={descargando} onClick={() => void descargar()}>Descargar Excel</Button></div>
          <p className={styles.nota}>El año se elige arriba, al lado del título. Los importes salen tal cual están cargados en el sistema: si falta importar algo de ARCA o clasificar percepciones, el archivo lo avisa al pie de cada hoja.</p>
        </div>
      </Card>
      <Card title="Qué trae el archivo">
        <ul className={styles.pasos}>
          {HOJAS.map((h) => <li key={h.nombre}><span><strong>{h.nombre}</strong> · {h.detalle}</span></li>)}
        </ul>
      </Card>
    </div>
  );
}
