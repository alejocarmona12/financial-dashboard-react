import { useState } from "react";
import { PageHeader, Tabs } from "../components/ui";
import IvaPanel from "../components/impuestos/IvaPanel";
import GananciasPanel from "../components/impuestos/GananciasPanel";
import ReportesPanel from "../components/impuestos/ReportesPanel";
import styles from "../components/impuestos/Impuestos.module.css";
import { puedeEditar } from "../utils/permisos";

type Pestania = "iva" | "ganancias" | "reportes";

export default function Impuestos() {
  const editar = puedeEditar("impuestos");
  const anioActual = new Date().getFullYear();
  const [anio, setAnio] = useState(anioActual);
  const [pestania, setPestania] = useState<Pestania>(() => {
    const ver = new URLSearchParams(window.location.search).get("ver");
    return ver === "ganancias" || ver === "reportes" ? ver : "iva";
  });
  const anios = Array.from({ length: 4 }, (_, i) => anioActual - i);

  return (
    <div className={styles.page}>
      <PageHeader
        breadcrumbs={[{ label: "Finanzas" }, { label: "Impuestos" }]}
        title="Impuestos"
        description="IVA mes a mes e Ingresos Brutos, y la estimación anual de Ganancias. Son estimaciones para controlar y planificar: las declaraciones las presenta el contador."
        actions={
          <label className={styles.anio}>Año
            <select value={anio} onChange={(e) => setAnio(Number(e.target.value))}>{anios.map((a) => <option key={a} value={a}>{a}</option>)}</select>
          </label>
        }
      />
      <Tabs<Pestania> label="Impuestos" tabs={[{ id: "iva", label: "IVA mensual e IIBB" }, { id: "ganancias", label: "Ganancias" }, { id: "reportes", label: "Reportes para el contador" }]} active={pestania} onChange={setPestania} />
      {pestania === "iva" ? <IvaPanel anio={anio} editar={editar} /> : pestania === "ganancias" ? <GananciasPanel anio={anio} editar={editar} /> : <ReportesPanel anio={anio} />}
    </div>
  );
}
