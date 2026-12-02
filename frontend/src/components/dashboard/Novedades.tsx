import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check, Sparkles } from "lucide-react";
import { Button, Card } from "../ui";
import { abrirAsistente, obtenerNovedades, type Novedades as DatosNovedades } from "../../services/AsistenteService";
import { formatDate, formatMoney } from "../../utils/format";
import styles from "./Resumen.module.css";

const CLAVE = "novedades-ultima-visita";
const leerVisita = () => {
  try {
    return localStorage.getItem(CLAVE);
  } catch {
    return null;
  }
};

// Lo que se cargó desde la última vez que el dueño marcó las novedades como vistas.
export default function Novedades() {
  const [desde, setDesde] = useState(() => leerVisita() ?? new Date(Date.now() - 7 * 86400000).toISOString());
  const [datos, setDatos] = useState<DatosNovedades | null>(null);

  useEffect(() => {
    let vigente = true;
    obtenerNovedades(desde).then((d) => vigente && setDatos(d)).catch(() => vigente && setDatos(null));
    return () => { vigente = false; };
  }, [desde]);

  const marcarVisto = () => {
    const ahora = new Date().toISOString();
    try { localStorage.setItem(CLAVE, ahora); } catch { /* sin almacenamiento: vale para esta visita */ }
    setDesde(ahora);
  };

  if (!datos) return null;
  const items = [
    datos.banco.cantidad > 0 && <><Link to="/banco">{datos.banco.cantidad} movimientos del banco</Link> importados{datos.banco.hasta ? ` (hasta el ${formatDate(datos.banco.hasta)})` : ""}: entraron {formatMoney(datos.banco.entradas)} y salieron {formatMoney(Math.abs(datos.banco.salidas))}.</>,
    datos.banco.cobros.length > 0 && <>{datos.banco.cobros.length} {datos.banco.cobros.length === 1 ? "transferencia de cliente" : "transferencias de clientes"} en el banco por {formatMoney(datos.banco.cobros.reduce((s, c) => s + c.importe, 0))}.</>,
    datos.cobros.length > 0 && <><Link to="/cobros">{datos.cobros.length} {datos.cobros.length === 1 ? "orden de pago cargada" : "órdenes de pago cargadas"}</Link> por {formatMoney(datos.cobros.reduce((s, c) => s + c.neto, 0))} netos.</>,
    datos.compras.cantidad > 0 && <><Link to="/compras">{datos.compras.cantidad} compras nuevas</Link> por {formatMoney(datos.compras.total)}.</>,
    datos.cargasCombustible > 0 && <><Link to="/gastos-combustible">{datos.cargasCombustible} cargas de combustible</Link> nuevas.</>,
    datos.mantenimientos > 0 && <><Link to="/mantenimiento">{datos.mantenimientos} mantenimientos</Link> registrados.</>,
  ].filter(Boolean);

  return (
    <Card>
      <div className={styles.novedades}>
        <div className={styles.novedadesCabecera}>
          <h2>Novedades <small>desde el {formatDate(datos.desde)}</small></h2>
          <div className={styles.novedadesAcciones}>
            <Button variant="secondary" size="sm" icon={<Sparkles size={16} />} onClick={() => abrirAsistente("¿Qué novedades hay desde mi última visita y qué debería revisar?")}>Preguntar al asistente</Button>
            {items.length > 0 && <Button variant="ghost" size="sm" icon={<Check size={16} />} onClick={marcarVisto}>Marcar como visto</Button>}
          </div>
        </div>
        {items.length ? <ul>{items.map((it, i) => <li key={i}>{it}</li>)}</ul> : <p className={styles.novedadesVacio}>No se cargó nada nuevo desde entonces.</p>}
      </div>
    </Card>
  );
}
