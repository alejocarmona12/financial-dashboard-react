import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import api from "../services/Api";
import AuthLayout from "../components/Layout/AuthLayout";
import { Button, ErrorMessage, TextField, useFeedback } from "../components/ui";
import { getErrorMessage } from "../utils/errors";
import styles from "./Login.module.css";

const Register = () => {
  const navigate = useNavigate();
  const { notify } = useFeedback();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Con el registro cerrado (producción) esta pantalla vuelve al ingreso.
  useEffect(() => {
    api.get<{ habilitado: boolean }>("/auth/registro")
      .then((r) => { if (!r.data.habilitado) navigate("/", { replace: true }); })
      .catch(() => undefined);
  }, [navigate]);

  const handleRegister = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    if (password.length < 6) {
      setError("La contraseña debe tener al menos 6 caracteres.");
      return;
    }
    setLoading(true);
    try {
      await api.post("/auth/register", { name: name.trim(), email: email.trim(), password });
      notify({ type: "success", title: "Cuenta creada", message: "Ya podés iniciar sesión." });
      navigate("/");
    } catch (requestError) {
      // Los errores de validación llegan como lista ({ errors: [{ msg }] }).
      const validation = axios.isAxiosError(requestError) ? (requestError.response?.data as { errors?: Array<{ msg?: string }> } | undefined)?.errors : undefined;
      setError(validation?.[0]?.msg ?? getErrorMessage(requestError, "No se pudo crear la cuenta."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Crear cuenta"
      description="Registrate para empezar a usar el sistema de gestión."
      footer={<>¿Ya tenés cuenta? <Link to="/">Iniciar sesión</Link></>}
    >
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <form className={styles.form} onSubmit={handleRegister}>
        <TextField label="Nombre" autoComplete="name" required value={name} onChange={(e) => setName(e.target.value)} />
        <TextField label="Correo electrónico" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tu@email.com" />
        <TextField label="Contraseña" type="password" autoComplete="new-password" required minLength={6} hint="Mínimo 6 caracteres." value={password} onChange={(e) => setPassword(e.target.value)} />
        <Button type="submit" loading={loading} className={styles.submit}>Crear cuenta</Button>
      </form>
    </AuthLayout>
  );
};

export default Register;
