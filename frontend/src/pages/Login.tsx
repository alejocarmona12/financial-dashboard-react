import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import api from "../services/Api";
import AuthLayout from "../components/Layout/AuthLayout";
import { Button, ErrorMessage, TextField } from "../components/ui";
import { getErrorMessage } from "../utils/errors";
import { guardarSesion, inicioPara } from "../utils/permisos";
import styles from "./Login.module.css";

const Login = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const sessionExpired = searchParams.get("sesion") === "expirada";
  // El enlace para crear cuenta solo aparece si el servidor tiene el registro abierto.
  const [registroAbierto, setRegistroAbierto] = useState(false);
  useEffect(() => {
    api.get<{ habilitado: boolean }>("/auth/registro").then((r) => setRegistroAbierto(Boolean(r.data.habilitado))).catch(() => setRegistroAbierto(false));
  }, []);

  const handleLogin = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const response = await api.post("/auth/login", { email: email.trim(), password });
      guardarSesion({ token: response.data.token, email: response.data.email ?? email, name: response.data.name ?? "", rol: response.data.rol ?? "dueño", debeCambiarPassword: Boolean(response.data.debeCambiarPassword) });
      navigate(response.data.debeCambiarPassword ? "/cambiar-password" : inicioPara(response.data.rol ?? "dueño"));
    } catch (requestError) {
      setError(getErrorMessage(requestError, "No se pudo iniciar sesión."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Iniciar sesión"
      description="Ingresá con tu cuenta para acceder al sistema de gestión."
      footer={registroAbierto ? <>¿No tenés cuenta? <Link to="/register">Crear una cuenta</Link></> : <>¿No tenés usuario? Pedile al dueño que te cree uno.</>}
    >
      {sessionExpired && !error && <p className={styles.notice} role="status">Tu sesión venció. Volvé a ingresar para continuar.</p>}
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <form className={styles.form} onSubmit={handleLogin}>
        <TextField label="Correo electrónico" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tu@email.com" />
        <TextField label="Contraseña" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <Button type="submit" loading={loading} className={styles.submit}>Ingresar</Button>
      </form>
    </AuthLayout>
  );
};

export default Login;
