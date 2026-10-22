import { useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../services/Api";
import AuthLayout from "../components/Layout/AuthLayout";
import { Button, ErrorMessage, TextField, useFeedback } from "../components/ui";
import { getErrorMessage } from "../utils/errors";
import { clearSession } from "../utils/session";
import { guardarSesion, inicioPara, leerSesion } from "../utils/permisos";
import styles from "./Login.module.css";

// Cambio de contraseña. Es obligatorio la primera vez para los usuarios creados por el dueño.
export default function CambiarPassword() {
  const navigate = useNavigate();
  const { notify } = useFeedback();
  const temporal = Boolean(leerSesion().debeCambiarPassword);
  const [actual, setActual] = useState("");
  const [nueva, setNueva] = useState("");
  const [repetir, setRepetir] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (nueva.length < 8) return setError("La nueva contraseña tiene que tener al menos 8 caracteres.");
    if (nueva !== repetir) return setError("Las contraseñas nuevas no coinciden.");
    setLoading(true);
    try {
      await api.post("/auth/cambiar-password", { actual, nueva });
      guardarSesion({ debeCambiarPassword: false });
      notify({ type: "success", title: "Contraseña actualizada" });
      navigate(inicioPara(), { replace: true });
    } catch (requestError) {
      setError(getErrorMessage(requestError, "No se pudo cambiar la contraseña."));
    } finally {
      setLoading(false);
    }
  };

  const salir = () => {
    clearSession();
    navigate("/", { replace: true });
  };

  return (
    <AuthLayout
      title={temporal ? "Elegí tu contraseña" : "Cambiar contraseña"}
      description={temporal ? "Entraste con una contraseña temporal. Elegí una propia para seguir." : "Ingresá tu contraseña actual y la nueva."}
      footer={temporal ? <button type="button" className={styles.linkButton} onClick={salir}>Salir</button> : <button type="button" className={styles.linkButton} onClick={() => navigate(-1)}>Volver</button>}
    >
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <form className={styles.form} onSubmit={guardar}>
        <TextField label={temporal ? "Contraseña temporal" : "Contraseña actual"} type="password" autoComplete="current-password" required value={actual} onChange={(e) => setActual(e.target.value)} />
        <TextField label="Nueva contraseña" type="password" autoComplete="new-password" required hint="Al menos 8 caracteres." value={nueva} onChange={(e) => setNueva(e.target.value)} />
        <TextField label="Repetí la nueva contraseña" type="password" autoComplete="new-password" required value={repetir} onChange={(e) => setRepetir(e.target.value)} />
        <Button type="submit" loading={loading} className={styles.submit}>Guardar contraseña</Button>
      </form>
    </AuthLayout>
  );
}
