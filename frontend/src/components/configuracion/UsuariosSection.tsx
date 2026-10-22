import { useCallback, useEffect, useState } from "react";
import { KeyRound, Plus, Power, UserCog } from "lucide-react";
import { Button, Card, EmptyState, ErrorMessage, Modal, SelectField, Skeleton, StatusBadge, Table, TextField, cell, layout, useFeedback } from "../ui";
import { actualizarUsuario, crearUsuario, listarUsuarios, restablecerPassword, type Usuario } from "../../services/UsuarioService";
import { ETIQUETA_ROL, type Rol } from "../../utils/permisos";
import { getErrorMessage } from "../../utils/errors";
import styles from "./CatalogoSection.module.css";

const DESCRIPCION_ROL: Record<Exclude<Rol, "dueño">, string> = {
  contador: "Facturas, compras, gastos, cobros e impuestos. Consulta órdenes de compra y trabajos, sin modificarlos.",
  mantenimiento: "Mantenimiento y combustible de las máquinas. No ve totales de gasto, facturación ni finanzas.",
};

/** Contraseña temporal fácil de dictar: 3 palabras cortas + 2 números. */
const sugerirPassword = () => {
  const palabras = ["poda", "limon", "campo", "techo", "lateral", "finca", "cosecha", "tractor", "sol", "lluvia"];
  const p = () => palabras[Math.floor(Math.random() * palabras.length)];
  return `${p()}-${p()}-${Math.floor(10 + Math.random() * 89)}`;
};

export default function UsuariosSection() {
  const { notify, confirm } = useFeedback();
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modal, setModal] = useState<{ tipo: "nuevo" } | { tipo: "password"; usuario: Usuario } | null>(null);
  const [form, setForm] = useState({ name: "", email: "", rol: "contador" as Exclude<Rol, "dueño">, password: "" });
  const [errorForm, setErrorForm] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [creada, setCreada] = useState<{ email: string; password: string } | null>(null);

  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      setUsuarios(await listarUsuarios());
    } catch (e) {
      setError(getErrorMessage(e, "No se pudieron cargar los usuarios."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const abrirNuevo = () => {
    setForm({ name: "", email: "", rol: "contador", password: sugerirPassword() });
    setErrorForm("");
    setCreada(null);
    setModal({ tipo: "nuevo" });
  };

  const guardarNuevo = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorForm("");
    if (!form.name.trim() || !form.email.trim()) return setErrorForm("Completá el nombre y el correo.");
    if (form.password.length < 8) return setErrorForm("La contraseña temporal tiene que tener al menos 8 caracteres.");
    setGuardando(true);
    try {
      await crearUsuario({ ...form, name: form.name.trim(), email: form.email.trim() });
      setCreada({ email: form.email.trim().toLowerCase(), password: form.password });
      await cargar();
    } catch (err) {
      setErrorForm(getErrorMessage(err, "No se pudo crear el usuario."));
    } finally {
      setGuardando(false);
    }
  };

  const alternarActivo = async (u: Usuario) => {
    if (u.activo) {
      const ok = await confirm({ title: `¿Desactivar a ${u.name}?`, message: "No va a poder entrar al sistema. Lo que cargó se conserva. Lo podés volver a activar cuando quieras.", confirmLabel: "Desactivar", tone: "danger" });
      if (!ok) return;
    }
    try {
      await actualizarUsuario(u._id, { activo: !u.activo });
      notify({ type: "success", title: u.activo ? `${u.name} quedó desactivado` : `${u.name} quedó activo` });
      await cargar();
    } catch (e) {
      notify({ type: "error", title: "No se pudo cambiar el estado", message: getErrorMessage(e, "Intentá de nuevo.") });
    }
  };

  const cambiarRol = async (u: Usuario, rol: Exclude<Rol, "dueño">) => {
    try {
      await actualizarUsuario(u._id, { rol });
      notify({ type: "success", title: `${u.name} ahora es ${ETIQUETA_ROL[rol].toLowerCase()}` });
      await cargar();
    } catch (e) {
      notify({ type: "error", title: "No se pudo cambiar el rol", message: getErrorMessage(e, "Intentá de nuevo.") });
    }
  };

  const guardarPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (modal?.tipo !== "password") return;
    if (form.password.length < 8) return setErrorForm("La contraseña temporal tiene que tener al menos 8 caracteres.");
    setGuardando(true);
    try {
      await restablecerPassword(modal.usuario._id, form.password);
      setCreada({ email: modal.usuario.email, password: form.password });
      await cargar();
    } catch (err) {
      setErrorForm(getErrorMessage(err, "No se pudo restablecer la contraseña."));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Card
      flush
      title={<span className={styles.title}><UserCog size={18} />Usuarios</span>}
      subtitle="Quién puede entrar al sistema y qué puede hacer. Todos trabajan sobre los mismos datos de la empresa."
      actions={<Button size="sm" icon={<Plus size={16} />} onClick={abrirNuevo}>Agregar usuario</Button>}
    >
      {loading && usuarios.length === 0 ? (
        <div className={styles.padded}><Skeleton lines={3} /></div>
      ) : error ? (
        <div className={styles.padded}><ErrorMessage>{error}</ErrorMessage></div>
      ) : usuarios.length <= 1 ? (
        <EmptyState icon={<UserCog size={22} />} title="Solo estás vos" description="Agregá un usuario para el contador y otro para mantenimiento." action={<Button icon={<Plus size={16} />} onClick={abrirNuevo}>Agregar usuario</Button>} />
      ) : (
        <Table caption="Usuarios" minWidth={640} columns={[{ label: "Usuario" }, { label: "Rol" }, { label: "Estado" }, { label: "Acciones", srOnly: true }]}>
          {usuarios.map((u) => (
            <tr key={u._id} className={u.activo ? undefined : styles.inactive}>
              <td data-label="Usuario">
                <div className={cell.stack}><strong>{u.name}</strong><small>{u.email}</small></div>
              </td>
              <td data-label="Rol">
                {u.esDueño ? (
                  "Dueño"
                ) : (
                  <select className={layout.filterSelect} value={u.rol} aria-label={`Rol de ${u.name}`} onChange={(e) => void cambiarRol(u, e.target.value as Exclude<Rol, "dueño">)}>
                    <option value="contador">Contador</option>
                    <option value="mantenimiento">Mantenimiento</option>
                  </select>
                )}
              </td>
              <td data-label="Estado">
                {u.esDueño ? <StatusBadge status="Activo" tone="success" /> : !u.activo ? <StatusBadge status="Inactivo" tone="neutral" /> : u.debeCambiarPassword ? <StatusBadge status="Contraseña temporal" tone="warning" /> : <StatusBadge status="Activo" tone="success" />}
              </td>
              <td data-label="">
                {!u.esDueño && (
                  <div className={cell.actions}>
                    <Button variant="ghost" size="sm" iconOnly icon={<KeyRound size={16} />} aria-label={`Nueva contraseña temporal para ${u.name}`} title="Nueva contraseña temporal" onClick={() => { setForm((f) => ({ ...f, password: sugerirPassword() })); setErrorForm(""); setCreada(null); setModal({ tipo: "password", usuario: u }); }} />
                    <Button variant="ghost" size="sm" iconOnly icon={<Power size={16} />} aria-label={u.activo ? `Desactivar a ${u.name}` : `Activar a ${u.name}`} title={u.activo ? "Desactivar" : "Activar"} onClick={() => void alternarActivo(u)} />
                  </div>
                )}
              </td>
            </tr>
          ))}
        </Table>
      )}

      <Modal
        open={Boolean(modal)}
        locked={guardando}
        title={modal?.tipo === "password" ? `Nueva contraseña para ${modal.usuario.name}` : "Agregar usuario"}
        description={creada ? undefined : modal?.tipo === "password" ? "Le vas a pasar esta contraseña temporal; la va a tener que cambiar al entrar." : "Le vas a pasar el correo y la contraseña temporal; la va a tener que cambiar al entrar."}
        onClose={() => setModal(null)}
        footer={(requestClose) =>
          creada ? (
            <Button onClick={requestClose}>Listo</Button>
          ) : (
            <>
              <Button variant="secondary" onClick={requestClose} disabled={guardando}>Cancelar</Button>
              <Button type="submit" form="form-usuario" loading={guardando}>{modal?.tipo === "password" ? "Guardar contraseña" : "Crear usuario"}</Button>
            </>
          )
        }
      >
        {creada ? (
          <div className={styles.history} role="status">
            <h4>Pasale estos datos (por WhatsApp o en persona):</h4>
            <ul>
              <li>Dirección: {window.location.origin}</li>
              <li>Correo: <strong>{creada.email}</strong></li>
              <li>Contraseña temporal: <strong>{creada.password}</strong></li>
            </ul>
            <p>La primera vez que entre le va a pedir elegir una contraseña propia. Esta pantalla no se vuelve a mostrar.</p>
          </div>
        ) : (
          <form id="form-usuario" onSubmit={modal?.tipo === "password" ? guardarPassword : guardarNuevo} noValidate className={layout.formGrid}>
            {errorForm && <div className={layout.formFull}><ErrorMessage>{errorForm}</ErrorMessage></div>}
            {modal?.tipo === "nuevo" && (
              <>
                <TextField label="Nombre" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                <TextField label="Correo" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                <div className={layout.formFull}>
                  <SelectField label="Rol" value={form.rol} hint={DESCRIPCION_ROL[form.rol]} onChange={(e) => setForm({ ...form, rol: e.target.value as Exclude<Rol, "dueño"> })}>
                    <option value="contador">Contador</option>
                    <option value="mantenimiento">Mantenimiento</option>
                  </SelectField>
                </div>
              </>
            )}
            <div className={layout.formFull}>
              <TextField label="Contraseña temporal" required value={form.password} hint="Se propone una fácil de dictar; la podés cambiar. Al menos 8 caracteres." onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </div>
          </form>
        )}
      </Modal>
    </Card>
  );
}
