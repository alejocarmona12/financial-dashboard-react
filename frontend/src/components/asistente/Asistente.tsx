import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Send, Sparkles, Trash2, X } from "lucide-react";
import { Button } from "../ui";
import { EVENTO_ABRIR_ASISTENTE, preguntarAsistente, type MensajeAsistente } from "../../services/AsistenteService";
import { getErrorMessage } from "../../utils/errors";
import { rolActual } from "../../utils/permisos";
import styles from "./Asistente.module.css";

const CLAVE = "asistente-conversacion";
const leerGuardada = (): MensajeAsistente[] => {
  try {
    return JSON.parse(sessionStorage.getItem(CLAVE) ?? "[]") as MensajeAsistente[];
  } catch {
    return [];
  }
};

const SUGERENCIAS: Record<string, string[]> = {
  dueño: ["¿Qué novedades hay esta semana?", "¿Cuánta plata hay en el banco y cómo viene el mes?", "¿Qué cobros están sin orden de pago?", "¿Cuánto gasté en combustible por máquina este año?"],
  contador: ["¿Cómo viene la posición de IVA del último mes?", "¿Qué retenciones sufrimos este año?", "¿Cuántas percepciones faltan clasificar?"],
  mantenimiento: ["¿Cuándo fue el último mantenimiento de cada máquina?", "¿Cuántos litros cargó cada máquina este mes?"],
};

const valor = (v: unknown) => (typeof v === "number" ? v.toLocaleString("es-AR") : typeof v === "object" && v !== null ? JSON.stringify(v) : String(v));

// Chat con el asistente (IA). Solo consulta datos del gestor; los borradores se cargan a mano en la pantalla.
export default function Asistente() {
  const [abierto, setAbierto] = useState(false);
  const [mensajes, setMensajes] = useState<MensajeAsistente[]>(leerGuardada);
  const [texto, setTexto] = useState("");
  const [pensando, setPensando] = useState(false);
  const [error, setError] = useState("");
  const lista = useRef<HTMLDivElement>(null);
  const entrada = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    try {
      sessionStorage.setItem(CLAVE, JSON.stringify(mensajes.slice(-30)));
    } catch {
      // Sin almacenamiento: la conversación dura mientras la página esté abierta.
    }
    lista.current?.scrollTo({ top: lista.current.scrollHeight });
  }, [mensajes, pensando]);

  const enviar = async (pregunta: string) => {
    const t = pregunta.trim();
    if (!t || pensando) return;
    const nuevos: MensajeAsistente[] = [...mensajes, { role: "user", content: t }];
    setMensajes(nuevos);
    setTexto("");
    setError("");
    setPensando(true);
    try {
      const r = await preguntarAsistente(nuevos);
      setMensajes([...nuevos, { role: "assistant", content: r.respuesta, borradores: r.borradores }]);
    } catch (e) {
      setError(getErrorMessage(e, "El asistente no pudo responder en este momento."));
    } finally {
      setPensando(false);
    }
  };

  useEffect(() => {
    const abrir = (e: Event) => {
      setAbierto(true);
      const pregunta = (e as CustomEvent<string | undefined>).detail;
      if (pregunta) void enviar(pregunta);
      else setTimeout(() => entrada.current?.focus(), 50);
    };
    window.addEventListener(EVENTO_ABRIR_ASISTENTE, abrir);
    return () => window.removeEventListener(EVENTO_ABRIR_ASISTENTE, abrir);
  });

  useEffect(() => {
    if (!abierto) return;
    const cerrar = (e: KeyboardEvent) => e.key === "Escape" && setAbierto(false);
    document.addEventListener("keydown", cerrar);
    return () => document.removeEventListener("keydown", cerrar);
  }, [abierto]);

  if (!abierto)
    return (
      <button type="button" className={styles.boton} onClick={() => { setAbierto(true); setTimeout(() => entrada.current?.focus(), 50); }}>
        <Sparkles size={18} aria-hidden="true" /> Asistente
      </button>
    );

  return (
    <section className={styles.panel} role="dialog" aria-label="Asistente">
      <header className={styles.cabecera}>
        <Sparkles size={18} aria-hidden="true" />
        <strong>Asistente<small>Consulta los datos del gestor. No carga ni cambia nada.</small></strong>
        {mensajes.length > 0 && <Button variant="ghost" size="sm" iconOnly icon={<Trash2 size={16} />} aria-label="Borrar la conversación" title="Nueva conversación" onClick={() => { setMensajes([]); setError(""); }} />}
        <Button variant="ghost" size="sm" iconOnly icon={<X size={18} />} aria-label="Cerrar el asistente" onClick={() => setAbierto(false)} />
      </header>

      <div className={styles.mensajes} ref={lista} aria-live="polite">
        {mensajes.length === 0 && (
          <div className={styles.bienvenida}>
            <p>Preguntame por el banco, los cobros, las compras, los impuestos, el combustible o las máquinas. Respondo con los datos cargados en el gestor.</p>
            <div className={styles.sugerencias}>
              {(SUGERENCIAS[rolActual()] ?? SUGERENCIAS.dueño).map((s) => (
                <button key={s} type="button" className={styles.sugerencia} onClick={() => void enviar(s)}>{s}</button>
              ))}
            </div>
          </div>
        )}
        {mensajes.map((m, i) => (
          <div key={i} style={{ display: "contents" }}>
            <div className={`${styles.burbuja} ${m.role === "user" ? styles.usuario : styles.asistente}`}>{m.content}</div>
            {m.borradores?.map((b, j) => (
              <div key={j} className={styles.borrador}>
                <span className={styles.borradorTitulo}>Borrador · {b.titulo}</span>
                <span>{b.resumen}</span>
                <dl>{Object.entries(b.datos).map(([k, v]) => <div key={k} style={{ display: "contents" }}><dt>{k}</dt><dd>{valor(v)}</dd></div>)}</dl>
                <small>No se guardó nada. Revisalo y cargalo vos en la pantalla.</small>
                <Link to={b.pantalla} onClick={() => setAbierto(false)}>Ir a {b.titulo === "Factura" || b.titulo === "Orden de pago" ? "Cobros" : b.titulo}</Link>
              </div>
            ))}
          </div>
        ))}
        {pensando && <p className={styles.pensando}>Consultando el gestor…</p>}
        {error && <div className={`${styles.burbuja} ${styles.error}`}>{error}</div>}
      </div>

      <form className={styles.formulario} onSubmit={(e) => { e.preventDefault(); void enviar(texto); }}>
        <textarea
          ref={entrada}
          value={texto}
          rows={1}
          placeholder="Escribí tu pregunta…"
          aria-label="Pregunta para el asistente"
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void enviar(texto); } }}
        />
        <Button type="submit" iconOnly icon={<Send size={18} />} aria-label="Enviar" disabled={!texto.trim() || pensando} />
      </form>
      <p className={styles.nota}>Las respuestas las arma una IA con los datos del gestor: revisá las cifras importantes antes de decidir.</p>
    </section>
  );
}
