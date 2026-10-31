import { useState } from "react";
import { PageHeader, Tabs } from "../components/ui";
import IvaPanel from "../components/impuestos/IvaPanel";
import GananciasPanel from "../components/impuestos/GananciasPanel";
import ReportesPanel from "../components/impuestos/ReportesPanel";
import styles from "../components/impuestos/Impuestos.module.css";
import { puedeEditar } from "../utils/permisos";
import SelectorAnio from "../components/compartidos/SelectorAnio";
import { useAnioTrabajo } from "../utils/anioTrabajo";

type Pestania = "iva" | "ganancias" | "reportes";

export default function Impuestos() {
  const editar = puedeEditar("impuestos");
  const [anio, setAnio] = useAnioTrabajo();
  const [pestania, setPestania] = useState<Pestania>(() => {
    const ver = new URLSearchParams(window.location.search).get("ver");
    return ver === "ganancias" || ver === "reportes" ? ver : "iva";
  });

  return (
    <div className={styles.page}>
      <PageHeader
        breadcrumbs={[{ label: "Finanzas" }, { label: "Impuestos" }]}
        title={`Impuestos ${anio}`}
        description="IVA mes a mes e Ingresos Brutos, y la estimación anual de Ganancias. Son estimaciones para controlar y planificar: las declaraciones las presenta el contador."
      />
      <SelectorAnio anio={anio} onChange={setAnio} ayuda={`IVA, Ganancias y reportes de ${anio}`} />
      <Tabs<Pestania> label="Impuestos" tabs={[{ id: "iva", label: "IVA mensual e IIBB" }, { id: "ganancias", label: "Ganancias" }, { id: "reportes", label: "Reportes para el contador" }]} active={pestania} onChange={setPestania} />
      {pestania === "iva" ? <IvaPanel anio={anio} editar={editar} /> : pestania === "ganancias" ? <GananciasPanel anio={anio} editar={editar} /> : <ReportesPanel anio={anio} />}
    </div>
  );
}
