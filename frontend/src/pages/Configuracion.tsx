import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Building2, Landmark, MapPin, Percent, Tractor, Users, Wrench, UserRound } from "lucide-react";
import { PageHeader, Tabs } from "../components/ui";
import CatalogoSection, { type CampoDef, type ColumnaDef, type Sugerencias } from "../components/configuracion/CatalogoSection";
import EmpresaSection from "../components/configuracion/EmpresaSection";
import UsuariosSection from "../components/configuracion/UsuariosSection";
import AsistenteSection from "../components/configuracion/AsistenteSection";
import { puedeVer } from "../utils/permisos";
import catalogoStyles from "../components/configuracion/CatalogoSection.module.css";
import {
  CATEGORIAS_LABOR,
  CONDICIONES_IVA,
  IMPUESTOS_RETENCION,
  ROLES_PERSONA,
  TIPOS_CUENTA,
  TIPOS_MAQUINA,
  type Cliente,
  type CuentaBancaria,
  type Finca,
  type Maquina,
  type Persona,
  type TipoLabor,
  type TipoRetencion,
} from "../types/Configuracion";
import { claveDe } from "../services/ConfiguracionService";
import { SUGERENCIAS } from "../data/sugerenciasPlanilla";
import { formatDate, formatMoney, formatPercent } from "../utils/format";
import styles from "./Configuracion.module.css";

const SECCIONES = [
  { id: "empresa", label: "Empresa" },
  { id: "clientes", label: "Clientes y fincas" },
  { id: "labores", label: "Labores y precios" },
  { id: "personal", label: "Personal y máquinas" },
  { id: "cuentas", label: "Cuentas bancarias" },
  { id: "retenciones", label: "Retenciones" },
  { id: "usuarios", label: "Usuarios" },
  { id: "asistente", label: "Asistente" },
] as const;

type SeccionId = (typeof SECCIONES)[number]["id"];

const opciones = (valores: readonly string[]) => valores.map((valor) => ({ value: valor, label: valor }));
const texto = (valor?: string) => (valor && valor.trim() ? valor : "—");
const fechaInput = (valor?: string) => (valor ? String(valor).slice(0, 10) : "");

export default function Configuracion() {
  const [params, setParams] = useSearchParams();
  const seccionParam = params.get("seccion");
  const secciones = SECCIONES.filter((s) => (s.id !== "usuarios" && s.id !== "asistente") || puedeVer("usuarios"));
  const seccion: SeccionId = secciones.some((s) => s.id === seccionParam) ? (seccionParam as SeccionId) : "empresa";
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [personas, setPersonas] = useState<Persona[]>([]);

  const cambiarSeccion = (id: SeccionId) => setParams(id === "empresa" ? {} : { seccion: id }, { replace: true });

  const nombreCliente = useMemo(() => new Map(clientes.map((c) => [c._id, c.nombre])), [clientes]);
  const nombrePersona = useMemo(() => new Map(personas.map((p) => [p._id, p.nombre])), [personas]);
  const idCliente = (nombre: unknown) => clientes.find((c) => claveDe(c.nombre) === claveDe(nombre))?._id ?? "";
  const idPersona = (nombre: unknown) => personas.find((p) => claveDe(p.nombre) === claveDe(nombre))?._id ?? "";

  // ---------- Clientes ----------
  const camposCliente: CampoDef[] = [
    { name: "nombre", label: "Nombre o razón social", required: true, full: true },
    { name: "cuit", label: "CUIT", placeholder: "XX-XXXXXXXX-X", hint: "Opcional. Se verifica el dígito verificador." },
    { name: "condicionIva", label: "Condición frente al IVA", type: "select", options: opciones(CONDICIONES_IVA) },
    { name: "email", label: "Email" },
    { name: "telefono", label: "Teléfono" },
    { name: "observaciones", label: "Observaciones", type: "textarea" },
  ];
  const columnasCliente: ColumnaDef<Cliente>[] = [
    { label: "Cliente", render: (c) => <strong>{c.nombre}</strong> },
    { label: "CUIT", render: (c) => <span className={styles.mono}>{texto(c.cuit)}</span> },
    { label: "Condición IVA", render: (c) => texto(c.condicionIva) },
  ];
  const sugerenciasClientes: Sugerencias = {
    items: SUGERENCIAS.clientes,
    describir: (i) => String(i.nombre),
    clave: (i) => claveDe(i.nombre),
  };

  // ---------- Fincas ----------
  const camposFinca: CampoDef[] = [
    { name: "nombre", label: "Nombre de la finca", required: true },
    { name: "clienteId", label: "Cliente", type: "select", options: clientes.filter((c) => c.activo).map((c) => ({ value: c._id, label: c.nombre })) },
    { name: "ubicacion", label: "Ubicación", full: true },
    { name: "observaciones", label: "Observaciones", type: "textarea" },
  ];
  const columnasFinca: ColumnaDef<Finca>[] = [
    { label: "Finca", render: (f) => <strong>{f.nombre}</strong> },
    { label: "Cliente", render: (f) => texto(f.clienteId ? nombreCliente.get(f.clienteId) : "") },
    { label: "Ubicación", render: (f) => texto(f.ubicacion) },
  ];
  const sugerenciasFincas: Sugerencias = {
    items: SUGERENCIAS.fincas,
    describir: (i) => `${i.nombre} · ${i.cliente}${idCliente(i.cliente) ? "" : " (cliente sin cargar)"}`,
    clave: (i) => claveDe(i.nombre),
    preparar: ({ cliente, ...resto }) => ({ ...resto, clienteId: idCliente(cliente) }),
  };

  // ---------- Labores ----------
  const camposLabor: CampoDef[] = [
    { name: "nombre", label: "Nombre de la labor", required: true },
    { name: "categoria", label: "Categoría", type: "select", required: true, options: opciones(CATEGORIAS_LABOR) },
    { name: "unidad", label: "Unidad", placeholder: "planta", hint: "Unidad sobre la que se cobra el precio." },
    { name: "precioUnitario", label: "Precio unitario sin IVA", type: "number", step: "0.01", required: true },
    { name: "alicuotaIva", label: "Alícuota de IVA (%)", type: "number", step: "0.01", required: true },
    { name: "pagoPorPlanta", label: "Pago al maquinista por planta", type: "number", step: "0.01", hint: "Lo que cobra cada integrante del equipo. Dejalo vacío si todavía no está definido." },
    { name: "vigenteDesde", label: "Vigente desde", type: "date", hint: "Al cambiar el precio o el pago, debe ser posterior a la vigencia actual." },
    { name: "observaciones", label: "Observaciones", type: "textarea" },
  ];
  const columnasLabor: ColumnaDef<TipoLabor>[] = [
    { label: "Labor", render: (l) => <strong>{l.nombre}</strong> },
    { label: "Categoría", render: (l) => l.categoria },
    { label: "Precio", align: "right", render: (l) => `${formatMoney(l.precioUnitario, 2)}${l.unidad ? ` / ${l.unidad}` : ""}` },
    { label: "IVA", align: "right", render: (l) => formatPercent(l.alicuotaIva) },
    { label: "Pago maquinista", align: "right", render: (l) => (l.pagoPorPlanta === null || l.pagoPorPlanta === undefined ? "Sin definir" : formatMoney(l.pagoPorPlanta, 2)) },
    { label: "Vigente desde", render: (l) => (l.vigenteDesde ? formatDate(l.vigenteDesde) : "—") },
  ];
  const historialLabor = (l: TipoLabor) =>
    l.historialPrecios?.length ? (
      <div className={catalogoStyles.history}>
        <h4>Tarifas anteriores</h4>
        <ul>
          {[...l.historialPrecios].reverse().map((h, index) => (
            <li key={index}>
              {formatMoney(h.precio, 2)}{h.pagoPorPlanta !== null && h.pagoPorPlanta !== undefined ? ` (pago ${formatMoney(h.pagoPorPlanta, 2)})` : ""} · {h.desde ? formatDate(h.desde) : "sin fecha"} → {h.hasta ? formatDate(h.hasta) : "—"}
            </li>
          ))}
        </ul>
      </div>
    ) : null;
  const sugerenciasLabores: Sugerencias = {
    items: SUGERENCIAS.labores,
    describir: (i) => `${i.nombre} (${i.categoria}) · ${formatMoney(Number(i.precioUnitario), 2)} + IVA ${i.alicuotaIva}% · desde ${formatDate(String(i.vigenteDesde))}`,
    clave: (i) => claveDe(i.nombre),
  };

  // ---------- Personal ----------
  const camposPersona: CampoDef[] = [
    { name: "nombre", label: "Nombre y apellido", required: true },
    { name: "rol", label: "Rol", type: "select", required: true, options: opciones(ROLES_PERSONA) },
    { name: "telefono", label: "Teléfono" },
    { name: "observaciones", label: "Observaciones", type: "textarea" },
  ];
  const columnasPersona: ColumnaDef<Persona>[] = [
    { label: "Nombre", render: (p) => <strong>{p.nombre}</strong> },
    { label: "Rol", render: (p) => p.rol },
    { label: "Teléfono", render: (p) => texto(p.telefono) },
  ];
  const sugerenciasPersonas: Sugerencias = {
    items: SUGERENCIAS.personas,
    describir: (i) => `${i.nombre} · ${i.rol}`,
    clave: (i) => claveDe(i.nombre),
  };

  // ---------- Máquinas ----------
  const camposMaquina: CampoDef[] = [
    { name: "nombre", label: "Nombre", required: true },
    { name: "tipo", label: "Tipo", type: "select", required: true, options: opciones(TIPOS_MAQUINA) },
    { name: "responsableId", label: "Responsable", type: "select", options: personas.filter((p) => p.activo).map((p) => ({ value: p._id, label: p.nombre })) },
    { name: "patente", label: "Código", placeholder: "Ej.: PHT003", hint: "El código con el que identifican la máquina." },
    { name: "observaciones", label: "Observaciones", type: "textarea" },
  ];
  const columnasMaquina: ColumnaDef<Maquina>[] = [
    { label: "Máquina", render: (m) => <strong>{m.nombre}</strong> },
    { label: "Tipo", render: (m) => m.tipo },
    { label: "Responsable", render: (m) => texto(m.responsableId ? nombrePersona.get(m.responsableId) : "") },
    { label: "Código", render: (m) => <span className={styles.mono}>{texto(m.patente)}</span> },
  ];
  const sugerenciasMaquinas: Sugerencias = {
    items: SUGERENCIAS.maquinas,
    describir: (i) => [i.nombre, i.tipo, i.responsable ? `${i.responsable}${idPersona(i.responsable) ? "" : " (persona sin cargar)"}` : ""].filter(Boolean).join(" · "),
    // Se compara por código (PHT003…): así no se duplica una máquina cargada con otro nombre.
    clave: (i) => claveDe(i.patente || i.nombre),
    preparar: ({ responsable, ...resto }) => ({ ...resto, responsableId: idPersona(responsable) }),
  };

  // ---------- Cuentas ----------
  const camposCuenta: CampoDef[] = [
    { name: "banco", label: "Banco", required: true },
    { name: "numero", label: "Número de cuenta", required: true },
    { name: "tipo", label: "Tipo de cuenta", type: "select", required: true, options: opciones(TIPOS_CUENTA) },
    { name: "cbu", label: "CBU", hint: "Opcional. 22 dígitos." },
    { name: "alias", label: "Alias" },
    { name: "observaciones", label: "Observaciones", type: "textarea" },
  ];
  const columnasCuenta: ColumnaDef<CuentaBancaria>[] = [
    { label: "Banco", render: (c) => <strong>{c.banco}</strong> },
    { label: "Número", render: (c) => <span className={styles.mono}>{c.numero}</span> },
    { label: "Tipo", render: (c) => c.tipo },
    { label: "CBU / alias", render: (c) => <span className={styles.mono}>{texto(c.cbu || c.alias)}</span> },
  ];
  const sugerenciasCuentas: Sugerencias = {
    items: SUGERENCIAS.cuentas,
    describir: (i) => `${i.banco} · ${i.numero}`,
    clave: (i) => claveDe(i.banco, i.numero),
  };

  // ---------- Retenciones ----------
  const camposRetencion: CampoDef[] = [
    { name: "nombre", label: "Nombre", required: true },
    { name: "impuesto", label: "Impuesto", type: "select", required: true, options: opciones(IMPUESTOS_RETENCION) },
    { name: "jurisdiccion", label: "Jurisdicción", placeholder: "Ej.: Tucumán", hint: "Para Ingresos Brutos." },
    { name: "regimen", label: "Régimen o resolución", placeholder: "Ej.: RG 830" },
    { name: "observaciones", label: "Observaciones", type: "textarea" },
  ];
  const columnasRetencion: ColumnaDef<TipoRetencion>[] = [
    { label: "Retención", render: (r) => <strong>{r.nombre}</strong> },
    { label: "Impuesto", render: (r) => r.impuesto },
    { label: "Jurisdicción", render: (r) => texto(r.jurisdiccion) },
    { label: "Régimen", render: (r) => texto(r.regimen) },
  ];
  const sugerenciasRetenciones: Sugerencias = {
    items: SUGERENCIAS.retenciones,
    describir: (i) => `${i.nombre}${i.regimen ? ` · ${i.regimen}` : ""}`,
    clave: (i) => claveDe(i.nombre),
  };

  return (
    <div className={styles.page}>
      <PageHeader
        title="Configuración"
        description="Datos maestros que después se eligen de una lista en trabajos, facturas y cobros. Lo que ya no uses, desactivalo: se conserva el historial."
      />

      <Tabs<SeccionId> label="Secciones de configuración" tabs={secciones.map((s) => ({ id: s.id, label: s.label }))} active={seccion} onChange={cambiarSeccion} />

      <div className={styles.sections} role="tabpanel" aria-label={SECCIONES.find((s) => s.id === seccion)?.label}>
        {seccion === "empresa" && <EmpresaSection />}
        {seccion === "usuarios" && <UsuariosSection />}
        {seccion === "asistente" && <AsistenteSection />}

        {seccion === "clientes" && (
          <>
            <CatalogoSection<Cliente>
              catalogo="clientes"
              titulo="Clientes"
              descripcion="Empresas a las que se les factura."
              singular="cliente"
              icono={<Users size={18} />}
              campos={camposCliente}
              columnas={columnasCliente}
              vacio={() => ({ nombre: "", cuit: "", condicionIva: "", email: "", telefono: "", observaciones: "" })}
              aFormulario={(c) => ({ nombre: c.nombre, cuit: c.cuit ?? "", condicionIva: c.condicionIva ?? "", email: c.email ?? "", telefono: c.telefono ?? "", observaciones: c.observaciones ?? "" })}
              nombreDe={(c) => c.nombre}
              claveItem={(c) => claveDe(c.nombre)}
              sugerencias={sugerenciasClientes}
              onCambio={setClientes}
            />
            <CatalogoSection<Finca>
              catalogo="fincas"
              titulo="Fincas"
              descripcion="Lugares donde se realizan los trabajos, asociados a su cliente."
              singular="finca"
              icono={<MapPin size={18} />}
              campos={camposFinca}
              columnas={columnasFinca}
              vacio={() => ({ nombre: "", clienteId: "", ubicacion: "", observaciones: "" })}
              aFormulario={(f) => ({ nombre: f.nombre, clienteId: f.clienteId ?? "", ubicacion: f.ubicacion ?? "", observaciones: f.observaciones ?? "" })}
              nombreDe={(f) => f.nombre}
              claveItem={(f) => claveDe(f.nombre)}
              sugerencias={sugerenciasFincas}
            />
          </>
        )}

        {seccion === "labores" && (
          <CatalogoSection<TipoLabor>
            catalogo="labores"
            titulo="Tipos de labor"
            descripcion="Precio por planta sin IVA, pago por planta a cada maquinista y su vigencia. Al cambiar la tarifa, la anterior queda en el historial."
            singular="labor"
            icono={<Wrench size={18} />}
            campos={camposLabor}
            columnas={columnasLabor}
            vacio={() => ({ nombre: "", categoria: "General", unidad: "planta", precioUnitario: "", alicuotaIva: "", pagoPorPlanta: "", vigenteDesde: "", observaciones: "" })}
            aFormulario={(l) => ({ nombre: l.nombre, categoria: l.categoria, unidad: l.unidad ?? "", precioUnitario: l.precioUnitario, alicuotaIva: l.alicuotaIva, pagoPorPlanta: l.pagoPorPlanta ?? "", vigenteDesde: fechaInput(l.vigenteDesde), observaciones: l.observaciones ?? "" })}
            nombreDe={(l) => l.nombre}
            claveItem={(l) => claveDe(l.nombre)}
            sugerencias={sugerenciasLabores}
            extraEdicion={historialLabor}
          />
        )}

        {seccion === "personal" && (
          <>
            <CatalogoSection<Persona>
              catalogo="personas"
              titulo="Personal"
              descripcion="Maquinistas, ayudantes y administración."
              singular="persona"
              icono={<UserRound size={18} />}
              campos={camposPersona}
              columnas={columnasPersona}
              vacio={() => ({ nombre: "", rol: "Maquinista", telefono: "", observaciones: "" })}
              aFormulario={(p) => ({ nombre: p.nombre, rol: p.rol, telefono: p.telefono ?? "", observaciones: p.observaciones ?? "" })}
              nombreDe={(p) => p.nombre}
              claveItem={(p) => claveDe(p.nombre)}
              sugerencias={sugerenciasPersonas}
              onCambio={setPersonas}
            />
            <CatalogoSection<Maquina>
              catalogo="maquinas"
              titulo="Máquinas"
              descripcion="Podadoras laterales y techeras, con su código y responsable."
              singular="máquina"
              icono={<Tractor size={18} />}
              campos={camposMaquina}
              columnas={columnasMaquina}
              vacio={() => ({ nombre: "", tipo: "Podadora lateral", responsableId: "", patente: "", observaciones: "" })}
              aFormulario={(m) => ({ nombre: m.nombre, tipo: m.tipo, responsableId: m.responsableId ?? "", patente: m.patente ?? "", observaciones: m.observaciones ?? "" })}
              nombreDe={(m) => m.nombre}
              claveItem={(m) => claveDe(m.patente || m.nombre)}
              sugerencias={sugerenciasMaquinas}
            />
          </>
        )}

        {seccion === "cuentas" && (
          <CatalogoSection<CuentaBancaria>
            catalogo="cuentas"
            titulo="Cuentas bancarias"
            descripcion="Cuentas donde se acreditan los cobros."
            singular="cuenta"
            icono={<Landmark size={18} />}
            campos={camposCuenta}
            columnas={columnasCuenta}
            vacio={() => ({ banco: "", numero: "", tipo: "Cuenta corriente", cbu: "", alias: "", observaciones: "" })}
            aFormulario={(c) => ({ banco: c.banco, numero: c.numero, tipo: c.tipo, cbu: c.cbu ?? "", alias: c.alias ?? "", observaciones: c.observaciones ?? "" })}
            nombreDe={(c) => `${c.banco} ${c.numero}`}
            claveItem={(c) => claveDe(c.banco, c.numero)}
            sugerencias={sugerenciasCuentas}
          />
        )}

        {seccion === "retenciones" && (
          <CatalogoSection<TipoRetencion>
            catalogo="retenciones"
            titulo="Tipos de retención"
            descripcion="Impuestos que el cliente retiene al pagar. Solo se registran los tipos; los importes salen de cada certificado."
            singular="retención"
            icono={<Percent size={18} />}
            campos={camposRetencion}
            columnas={columnasRetencion}
            vacio={() => ({ nombre: "", impuesto: "IVA", jurisdiccion: "", regimen: "", observaciones: "" })}
            aFormulario={(r) => ({ nombre: r.nombre, impuesto: r.impuesto, jurisdiccion: r.jurisdiccion ?? "", regimen: r.regimen ?? "", observaciones: r.observaciones ?? "" })}
            nombreDe={(r) => r.nombre}
            claveItem={(r) => claveDe(r.nombre)}
            sugerencias={sugerenciasRetenciones}
          />
        )}
      </div>

      <p className={styles.footnote}>
        <Building2 size={14} aria-hidden="true" /> Los sugeridos salen de la planilla de Excel; no se cargan CUIT, alícuotas de retención ni datos que no figuran ahí.
      </p>
    </div>
  );
}
