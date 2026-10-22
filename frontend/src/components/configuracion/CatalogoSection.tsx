import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Pencil, Plus, Power, Sparkles, Trash2 } from "lucide-react";
import type { CatalogoBase, CatalogoId } from "../../types/Configuracion";
import { actualizarEnCatalogo, crearEnCatalogo, eliminarDeCatalogo, listarCatalogo } from "../../services/ConfiguracionService";
import { Button, Card, EmptyState, ErrorMessage, Modal, SelectField, Skeleton, StatusBadge, Table, TextAreaField, TextField, cell, layout, useFeedback } from "../ui";
import { getErrorMessage } from "../../utils/errors";
import { puedeEditar } from "../../utils/permisos";
import { focusFirstError } from "../../utils/forms";
import styles from "./CatalogoSection.module.css";

export interface CampoDef {
  name: string;
  label: string;
  type?: "text" | "number" | "select" | "date" | "textarea";
  required?: boolean;
  options?: Array<{ value: string; label: string }>;
  hint?: string;
  placeholder?: string;
  full?: boolean;
  step?: string;
}

export interface ColumnaDef<T> {
  label: string;
  align?: "right";
  render: (item: T) => ReactNode;
}

export interface Sugerencias {
  items: ReadonlyArray<Record<string, unknown>>;
  /** Texto de cada fila en la vista previa. */
  describir: (item: Record<string, unknown>) => string;
  /** Clave para saber si ya está cargado (se compara con claveItem). */
  clave: (item: Record<string, unknown>) => string;
  /** Convierte la sugerencia en datos para guardar (por ejemplo, resuelve el cliente de una finca). */
  preparar?: (item: Record<string, unknown>) => Record<string, unknown>;
}

interface Props<T extends CatalogoBase> {
  catalogo: CatalogoId;
  titulo: string;
  descripcion: string;
  singular: string;
  icono: ReactNode;
  columnas: ColumnaDef<T>[];
  campos: CampoDef[];
  vacio: () => Record<string, unknown>;
  aFormulario: (item: T) => Record<string, unknown>;
  nombreDe: (item: T) => string;
  claveItem: (item: T) => string;
  sugerencias?: Sugerencias;
  /** Avisa al padre cuando cambia la lista (para usarla en otros catálogos). */
  onCambio?: (items: T[]) => void;
  /** Contenido extra al editar (por ejemplo, el historial de precios). */
  extraEdicion?: (item: T) => ReactNode;
}

type Errores = Record<string, string | undefined>;

export default function CatalogoSection<T extends CatalogoBase>(props: Props<T>) {
  const { catalogo, titulo, descripcion, singular, icono, columnas, campos, vacio, aFormulario, nombreDe, claveItem, sugerencias, onCambio, extraEdicion } = props;
  const { notify, confirm } = useFeedback();
  const editar = puedeEditar("configuracion");
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editando, setEditando] = useState<T | null>(null);
  const [modalAbierto, setModalAbierto] = useState(false);
  const [form, setForm] = useState<Record<string, unknown>>(vacio);
  const [snapshot, setSnapshot] = useState("");
  const [errores, setErrores] = useState<Errores>({});
  const [errorServidor, setErrorServidor] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [previewAbierto, setPreviewAbierto] = useState(false);
  const [importando, setImportando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const lista = await listarCatalogo<T>(catalogo);
      setItems(lista);
      onCambio?.(lista);
    } catch (requestError) {
      setError(getErrorMessage(requestError, `No se pudo cargar ${titulo.toLowerCase()}.`));
    } finally {
      setLoading(false);
    }
    // onCambio puede cambiar en cada render del padre; no debe recargar la lista.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalogo, titulo]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const clavesCargadas = useMemo(() => new Set(items.map(claveItem)), [items, claveItem]);
  const pendientes = useMemo(
    () => (sugerencias ? sugerencias.items.filter((item) => !clavesCargadas.has(sugerencias.clave(item))) : []),
    [sugerencias, clavesCargadas]
  );

  const abrir = (item: T | null) => {
    const base = item ? aFormulario(item) : vacio();
    setEditando(item);
    setForm(base);
    setSnapshot(JSON.stringify(base));
    setErrores({});
    setErrorServidor("");
    setModalAbierto(true);
  };

  const set = (campo: string, valor: unknown) => {
    setForm((prev) => ({ ...prev, [campo]: valor }));
    setErrores((prev) => ({ ...prev, [campo]: undefined }));
  };

  const formId = `form-${catalogo}`;

  const guardar = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorServidor("");
    const nuevos: Errores = {};
    for (const campo of campos) {
      if (campo.required && String(form[campo.name] ?? "").trim() === "") nuevos[campo.name] = `${campo.label}: completá este dato.`;
    }
    setErrores(nuevos);
    if (Object.values(nuevos).some(Boolean)) {
      focusFirstError(formId);
      return;
    }
    setGuardando(true);
    try {
      if (editando) {
        await actualizarEnCatalogo(catalogo, editando._id, form);
        notify({ type: "success", title: `${capitalizar(singular)} actualizado` });
      } else {
        await crearEnCatalogo(catalogo, form);
        notify({ type: "success", title: `${capitalizar(singular)} agregado` });
      }
      setModalAbierto(false);
      await cargar();
    } catch (requestError) {
      setErrorServidor(getErrorMessage(requestError, "No se pudo guardar."));
    } finally {
      setGuardando(false);
    }
  };

  const alternarActivo = async (item: T) => {
    try {
      await actualizarEnCatalogo(catalogo, item._id, { activo: !item.activo });
      notify({ type: "success", title: item.activo ? `${nombreDe(item)} quedó inactivo` : `${nombreDe(item)} quedó activo` });
      await cargar();
    } catch (requestError) {
      notify({ type: "error", title: "No se pudo cambiar el estado", message: getErrorMessage(requestError, "Intentá de nuevo.") });
    }
  };

  const eliminar = async (item: T) => {
    const ok = await confirm({
      title: `¿Eliminar "${nombreDe(item)}"?`,
      message: "Si ya se usa en algún registro, conviene desactivarlo en lugar de eliminarlo: deja de aparecer en las listas pero se conserva el historial.",
      confirmLabel: "Eliminar",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await eliminarDeCatalogo(catalogo, item._id);
      notify({ type: "success", title: "Eliminado" });
      await cargar();
    } catch (requestError) {
      notify({ type: "error", title: "No se pudo eliminar", message: getErrorMessage(requestError, "Intentá de nuevo.") });
    }
  };

  // Carga las sugerencias de la planilla que todavía no existen.
  const importar = async () => {
    if (!sugerencias) return;
    setImportando(true);
    let creados = 0;
    const fallidos: string[] = [];
    for (const item of pendientes) {
      try {
        await crearEnCatalogo(catalogo, sugerencias.preparar ? sugerencias.preparar(item) : { ...item });
        creados += 1;
      } catch (requestError) {
        fallidos.push(`${sugerencias.describir(item)}: ${getErrorMessage(requestError, "error")}`);
      }
    }
    setImportando(false);
    setPreviewAbierto(false);
    await cargar();
    if (fallidos.length === 0) notify({ type: "success", title: `${creados} ${creados === 1 ? "registro cargado" : "registros cargados"}` });
    else notify({ type: "error", title: `Se cargaron ${creados}; ${fallidos.length} con error`, message: fallidos.join(" · ") });
  };

  const renderCampo = (campo: CampoDef) => {
    const valor = form[campo.name];
    const comun = { label: campo.label, required: campo.required, hint: campo.hint, error: errores[campo.name] };
    let control: ReactNode;
    if (campo.type === "select") {
      control = (
        <SelectField {...comun} value={String(valor ?? "")} onChange={(e) => set(campo.name, e.target.value)}>
          {!campo.required && <option value="">Sin especificar</option>}
          {campo.options?.map((opcion) => <option key={opcion.value} value={opcion.value}>{opcion.label}</option>)}
        </SelectField>
      );
    } else if (campo.type === "textarea") {
      control = <TextAreaField {...comun} rows={3} value={String(valor ?? "")} placeholder={campo.placeholder} onChange={(e) => set(campo.name, e.target.value)} />;
    } else {
      control = (
        <TextField
          {...comun}
          type={campo.type ?? "text"}
          step={campo.step}
          min={campo.type === "number" ? "0" : undefined}
          inputMode={campo.type === "number" ? "decimal" : undefined}
          placeholder={campo.placeholder}
          value={valor === undefined || valor === null ? "" : String(valor)}
          onChange={(e) => set(campo.name, campo.type === "number" ? (e.target.value === "" ? "" : Number(e.target.value)) : e.target.value)}
        />
      );
    }
    return <div key={campo.name} className={campo.full || campo.type === "textarea" ? layout.formFull : undefined}>{control}</div>;
  };

  return (
    <Card
      flush
      title={<span className={styles.title}>{icono}{titulo}</span>}
      subtitle={descripcion}
      actions={
        <div className={styles.actions}>
          {editar && sugerencias && pendientes.length > 0 && items.length > 0 && (
            <Button variant="secondary" size="sm" icon={<Sparkles size={15} />} onClick={() => setPreviewAbierto(true)}>
              Sugeridos de la planilla ({pendientes.length})
            </Button>
          )}
          {editar && <Button size="sm" icon={<Plus size={16} />} onClick={() => abrir(null)}>Agregar {singular}</Button>}
        </div>
      }
    >
      {loading && items.length === 0 ? (
        <div className={styles.padded}><Skeleton lines={3} /></div>
      ) : error ? (
        <div className={styles.padded}><ErrorMessage>{error}</ErrorMessage></div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={icono}
          title={`${titulo}: todavía no hay nada cargado`}
          description={sugerencias && pendientes.length > 0 ? "Podés cargarlos a mano o empezar con los que figuran en tu planilla y después ajustarlos." : undefined}
          action={editar &&
            <div className={styles.emptyActions}>
              {sugerencias && pendientes.length > 0 && <Button variant="secondary" icon={<Sparkles size={16} />} onClick={() => setPreviewAbierto(true)}>Ver sugeridos de la planilla</Button>}
              <Button icon={<Plus size={16} />} onClick={() => abrir(null)}>Agregar {singular}</Button>
            </div>
          }
        />
      ) : (
        <Table caption={titulo} minWidth={640} columns={[...columnas.map((c) => ({ label: c.label, align: c.align })), { label: "Estado" }, { label: "Acciones", srOnly: true }]}>
          {items.map((item) => (
            <tr key={item._id} className={item.activo ? undefined : styles.inactive}>
              {columnas.map((columna) => (
                <td key={columna.label} data-label={columna.label} className={columna.align === "right" ? cell.right : undefined}>{columna.render(item)}</td>
              ))}
              <td data-label="Estado"><StatusBadge status={item.activo ? "Activo" : "Inactivo"} tone={item.activo ? "success" : "neutral"} /></td>
              <td data-label="">
                <div className={cell.actions}>
                  {editar && <><Button variant="ghost" size="sm" iconOnly icon={<Pencil size={16} />} aria-label={`Editar ${nombreDe(item)}`} title="Editar" onClick={() => abrir(item)} />
                  <Button variant="ghost" size="sm" iconOnly icon={<Power size={16} />} aria-label={item.activo ? `Desactivar ${nombreDe(item)}` : `Activar ${nombreDe(item)}`} title={item.activo ? "Desactivar" : "Activar"} onClick={() => void alternarActivo(item)} />
                  <Button variant="ghost" size="sm" iconOnly icon={<Trash2 size={16} />} aria-label={`Eliminar ${nombreDe(item)}`} title="Eliminar" onClick={() => void eliminar(item)} /></>}
                </div>
              </td>
            </tr>
          ))}
        </Table>
      )}

      <Modal
        open={modalAbierto}
        locked={guardando}
        dirty={snapshot !== "" && JSON.stringify(form) !== snapshot}
        title={editando ? `Editar ${singular}` : `Agregar ${singular}`}
        description="Los campos con * son obligatorios."
        onClose={() => setModalAbierto(false)}
        footer={(requestClose) => (
          <>
            <Button variant="secondary" onClick={requestClose} disabled={guardando}>Cancelar</Button>
            <Button type="submit" form={formId} loading={guardando}>{editando ? "Guardar cambios" : "Agregar"}</Button>
          </>
        )}
      >
        <form id={formId} onSubmit={guardar} noValidate className={layout.formGrid}>
          {errorServidor && <div className={layout.formFull}><ErrorMessage>{errorServidor}</ErrorMessage></div>}
          {campos.map(renderCampo)}
          {editando && extraEdicion && <div className={layout.formFull}>{extraEdicion(editando)}</div>}
        </form>
      </Modal>

      {sugerencias && (
        <Modal
          open={previewAbierto}
          locked={importando}
          title="Sugeridos de tu planilla"
          description="Estos datos figuran en la planilla de Excel. Revisalos: se cargan solo los que todavía no existen y después los podés editar."
          onClose={() => setPreviewAbierto(false)}
          footer={(requestClose) => (
            <>
              <Button variant="secondary" onClick={requestClose} disabled={importando}>Cancelar</Button>
              <Button loading={importando} onClick={() => void importar()} disabled={pendientes.length === 0}>Cargar {pendientes.length}</Button>
            </>
          )}
        >
          <ul className={styles.preview}>
            {sugerencias.items.map((item) => {
              const existe = clavesCargadas.has(sugerencias.clave(item));
              return (
                <li key={sugerencias.clave(item)} className={existe ? styles.previewExists : undefined}>
                  <span>{sugerencias.describir(item)}</span>
                  {existe && <small>Ya cargado</small>}
                </li>
              );
            })}
          </ul>
        </Modal>
      )}
    </Card>
  );
}

const capitalizar = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1);

