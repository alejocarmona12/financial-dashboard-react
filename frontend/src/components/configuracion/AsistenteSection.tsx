import { useEffect, useState } from "react";
import { Card, EmptyState, ErrorMessage, Skeleton, StatusBadge, Table, cell } from "../ui";
import { estadoAsistente, registroAsistente, type ConsultaRegistrada } from "../../services/AsistenteService";
import { getErrorMessage } from "../../utils/errors";
import { formatNumber } from "../../utils/format";

const fechaHora = (s: string) => new Date(s).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

// Registro de las preguntas al asistente: quién preguntó, qué consultó, tokens usados y qué respondió.
export default function AsistenteSection() {
  const [consultas, setConsultas] = useState<ConsultaRegistrada[] | null>(null);
  const [disponible, setDisponible] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  const [abierta, setAbierta] = useState<string | null>(null);

  useEffect(() => {
    estadoAsistente().then((e) => setDisponible(e.disponible)).catch(() => setDisponible(null));
    registroAsistente().then(setConsultas).catch((e) => setError(getErrorMessage(e, "No se pudo leer el registro.")));
  }, []);

  const tokens = (consultas ?? []).reduce((s, c) => ({ entrada: s.entrada + c.tokensEntrada, salida: s.salida + c.tokensSalida }), { entrada: 0, salida: 0 });

  return (
    <Card
      flush
      title="Asistente"
      subtitle={disponible === false
        ? "El asistente no está configurado: falta la clave ANTHROPIC_API_KEY en el servidor."
        : `Últimas preguntas. Tokens usados en esta lista: ${formatNumber(tokens.entrada, 0)} de entrada y ${formatNumber(tokens.salida, 0)} de salida (el costo se ve en console.anthropic.com).`}
    >
      {error ? <ErrorMessage>{error}</ErrorMessage> : !consultas ? <Skeleton /> : consultas.length === 0 ? (
        <EmptyState title="Todavía no hay preguntas" description="Cuando alguien use el asistente, acá vas a ver qué preguntó, qué consultó y qué le respondió." />
      ) : (
        <Table caption="Preguntas al asistente" minWidth={760} columns={[{ label: "Cuándo" }, { label: "Quién" }, { label: "Pregunta" }, { label: "Consultas" }, { label: "Tokens", align: "right" }, { label: "Resultado" }]}>
          {consultas.map((c) => (
            <tr key={c._id} onClick={() => setAbierta(abierta === c._id ? null : c._id)} style={{ cursor: "pointer" }}>
              <td data-label="Cuándo">{fechaHora(c.createdAt)}<small> · {Math.round(c.ms / 1000)} s</small></td>
              <td data-label="Quién">{c.usuarioNombre}<small> · {c.rol}</small></td>
              <td data-label="Pregunta" style={{ maxWidth: 360 }}>
                {c.pregunta}
                {abierta === c._id && <div style={{ marginTop: 8, whiteSpace: "pre-wrap", color: "var(--text-2)" }}>{c.error || c.respuesta}</div>}
              </td>
              <td data-label="Consultas">{c.pasos.length ? c.pasos.map((p) => `${p.herramienta}${p.ok ? "" : " (falló)"}`).join(", ") : "—"}</td>
              <td data-label="Tokens" className={cell.right}>{formatNumber(c.tokensEntrada + c.tokensSalida, 0)}</td>
              <td data-label="Resultado">{c.error ? <StatusBadge tone="danger" status="Error" /> : <StatusBadge tone="success" status={c.borradores ? `Respondió · ${c.borradores} borrador` : "Respondió"} />}</td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  );
}
