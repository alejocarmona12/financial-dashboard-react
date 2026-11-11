import { Types } from "mongoose";
import Compra, { DESTINOS_COMPRA, TIPOS_COMPROBANTE, type TipoComprobante } from "../Models/Compra";
import Proveedor from "../Models/Proveedor";
import { Maquina } from "../Models/catalogos";
import {
  DatosInvalidosError, cuitOpcional, digitosCuit, enlaceOpcional, fecha, importe, opcion, round2, texto, textoOpcional,
} from "../utils/validation";

// Reglas de las compras (comprobantes recibidos). Un solo lugar para manual e importación.
type Datos = Record<string, unknown>;

export const TOLERANCIA_CIERRE = 1; // pesos aceptados por redondeo entre la suma y el total

export const CAMPOS_ALICUOTA = ["neto0", "neto25", "iva25", "neto5", "iva5", "neto105", "iva105", "neto21", "iva21", "neto27", "iva27"] as const;
export type Alicuotas = Record<(typeof CAMPOS_ALICUOTA)[number], number>;
const NETOS = ["neto0", "neto25", "neto5", "neto105", "neto21", "neto27"] as const;
const IVAS = ["iva25", "iva5", "iva105", "iva21", "iva27"] as const;

export const alicuotasVacias = (): Alicuotas => Object.fromEntries(CAMPOS_ALICUOTA.map((c) => [c, 0])) as Alicuotas;
export const sumaNetos = (a: Alicuotas) => round2(NETOS.reduce((s, k) => s + (a[k] || 0), 0));
export const sumaIva = (a: Alicuotas) => round2(IVAS.reduce((s, k) => s + (a[k] || 0), 0));

export const tipoPorCodigo = (codigo: number): TipoComprobante | undefined => TIPOS_COMPROBANTE.find((t) => t.codigo === codigo);

/** Solo las letras A y M discriminan IVA: son las únicas que dan crédito fiscal. */
export const discriminaIva = (letra: string) => letra === "A" || letra === "M";

/** "XX-XXXXXXXX-X" si tiene 11 dígitos; si no, el texto tal cual (datos de ARCA, sin rechazar). */
export const formatoCuit = (value: unknown) => {
  const d = digitosCuit(value);
  return d.length === 11 ? `${d.slice(0, 2)}-${d.slice(2, 10)}-${d[10]}` : String(value ?? "").trim();
};

/** Importes con signo (las notas de crédito restan) y crédito fiscal computable. */
export const importesFiscales = (c: { notaCredito?: boolean; letra?: string; netoGravado?: number; noGravado?: number; exento?: number; totalIva?: number; otrosTributos?: number; otrosConceptos?: number; percepcionIva?: number; percepcionIibb?: number; total?: number }) => {
  const s = c.notaCredito ? -1 : 1;
  const iva = c.totalIva ?? 0;
  return {
    netoGravado: s * (c.netoGravado ?? 0),
    noGravado: s * (c.noGravado ?? 0),
    exento: s * (c.exento ?? 0),
    totalIva: s * iva,
    creditoFiscal: discriminaIva(c.letra ?? "") ? s * iva : 0,
    otrosTributos: s * (c.otrosTributos ?? 0),
    otrosConceptos: s * (c.otrosConceptos ?? 0),
    percepcionIva: s * (c.percepcionIva ?? 0),
    percepcionIibb: s * (c.percepcionIibb ?? 0),
    sinClasificar: s * round2((c.otrosTributos ?? 0) - (c.percepcionIva ?? 0) - (c.percepcionIibb ?? 0)),
    total: s * (c.total ?? 0),
  };
};

const entero = (value: unknown, campo: string) => {
  const n = Number(value);
  if (value === "" || value === null || value === undefined || !Number.isInteger(n) || n < 0) throw new DatosInvalidosError(`${campo}: ingresá un número entero.`);
  return n;
};

/** Punto de venta y número. Un ticket sin número recibe un número interno único (se muestra "s/n"). */
const numeracion = (d: Datos, tipoCodigo: number, actual?: Datos) => {
  const vacio = (v: unknown) => v === undefined || v === null || v === "";
  const pedirSinNumero = d.sinNumero === true || d.sinNumero === "true" || (vacio(d.numero) && TIPOS_SIN_NUMERO.includes(tipoCodigo));
  if (pedirSinNumero) {
    if (!TIPOS_SIN_NUMERO.includes(tipoCodigo)) throw new DatosInvalidosError("Número: solo los tickets y comprobantes informales pueden ir sin número.");
    const yaSinNumero = actual?.sinNumero === true;
    return { puntoVenta: 0, numero: yaSinNumero ? Number(actual!.numero) : Date.now(), sinNumero: true };
  }
  return { puntoVenta: entero(d.puntoVenta ?? 0, "Punto de venta"), numero: entero(d.numero, "Número"), sinNumero: false };
};

const montoOpcional = (value: unknown, campo: string) =>
  value === undefined || value === null || value === "" ? 0 : importe(value, campo, { mayorACero: false });

/** Clasificación de las percepciones: no puede superar "otros tributos". */
const clasificarPercepciones = (otros: number, percepcionIva: number, percepcionIibb: number) => {
  if (round2(percepcionIva + percepcionIibb) > round2(otros) + 0.01)
    throw new DatosInvalidosError("Las percepciones de IVA e IIBB suman más que los otros tributos del comprobante.");
  return { percepcionIva, percepcionIibb };
};

const destinoYMaquina = async (d: Datos, userId: string) => {
  const destino = opcion(d.destino || "Gasto general", DESTINOS_COMPRA, "El destino");
  let maquinaId: Types.ObjectId | undefined;
  if (d.maquinaId) {
    if (!Types.ObjectId.isValid(String(d.maquinaId))) throw new DatosInvalidosError("Máquina: el valor no es válido.");
    maquinaId = new Types.ObjectId(String(d.maquinaId));
    if (!(await Maquina.exists({ _id: maquinaId, userId }))) throw new DatosInvalidosError("La máquina no existe.");
  }
  if (destino === "Mantenimiento de máquina" && !maquinaId) throw new DatosInvalidosError("Máquina: elegí a qué máquina corresponde el gasto.");
  return { destino, maquinaId: destino === "Mantenimiento de máquina" || destino === "Combustible" ? maquinaId : undefined };
};

/** Campos que se pueden cambiar también en una compra importada de ARCA (no tocan lo fiscal). */
export const validarClasificacion = async (body: Datos, actual: Datos, userId: string) => {
  const d = { ...actual, ...body };
  const otros = Number(actual.otrosTributos ?? 0);
  return {
    ...(await destinoYMaquina(d, userId)),
    ...clasificarPercepciones(otros, montoOpcional(d.percepcionIva, "Percepción de IVA"), montoOpcional(d.percepcionIibb, "Percepción de IIBB")),
    descripcion: textoOpcional(d.descripcion, "La descripción", { max: 300 }),
    observaciones: textoOpcional(d.observaciones, "Las observaciones"),
    enlaceCorreo: enlaceOpcional(d.enlaceCorreo, "Link al correo"),
  };
};

/** Tipos que pueden no tener número impreso (tickets y comprobantes informales). */
export const TIPOS_SIN_NUMERO = [83, 0];

/** Compra cargada a mano: valida que los importes cierren. No calcula impuestos: se cargan como figuran en la factura. */
export const validarCompraManual = async (body: Datos, userId: string, actual?: Datos) => {
  const d = { ...(actual ?? {}), ...body };
  const tipo = tipoPorCodigo(Number(d.tipoCodigo));
  if (!tipo) throw new DatosInvalidosError("Tipo de comprobante: elegí una opción.");
  const proveedorNombre = texto(d.proveedorNombre, "Proveedor", { max: 150 });
  const proveedorCuit = cuitOpcional(d.proveedorCuit, "El CUIT del proveedor");

  const alicuotas = alicuotasVacias();
  const entrada = (d.alicuotas ?? {}) as Datos;
  for (const c of CAMPOS_ALICUOTA) alicuotas[c] = montoOpcional(entrada[c], `Importe ${c}`);
  const netoGravado = sumaNetos(alicuotas);
  const totalIva = sumaIva(alicuotas);
  if (!discriminaIva(tipo.letra) && (netoGravado > 0 || totalIva > 0))
    throw new DatosInvalidosError(`Un comprobante ${tipo.letra || "sin letra"} no discrimina IVA: cargá solo el total (no da crédito fiscal).`);

  const noGravado = montoOpcional(d.noGravado, "No gravado");
  const exento = montoOpcional(d.exento, "Exento");
  const percepcionIva = montoOpcional(d.percepcionIva, "Percepción de IVA");
  const percepcionIibb = montoOpcional(d.percepcionIibb, "Percepción de IIBB");
  const otrosIngresado = montoOpcional(d.otrosTributos, "Otros tributos");
  const otrosTributos = round2(Math.max(otrosIngresado, percepcionIva + percepcionIibb));
  const total = importe(d.total, "Total");
  if (discriminaIva(tipo.letra)) {
    const suma = round2(netoGravado + noGravado + exento + totalIva + otrosTributos);
    if (Math.abs(suma - total) > TOLERANCIA_CIERRE)
      throw new DatosInvalidosError(`Los importes no cierran: neto + IVA + otros suman ${suma.toFixed(2)} y el total es ${total.toFixed(2)}.`);
  } else if (otrosTributos + noGravado + exento > total + 0.01) {
    throw new DatosInvalidosError("Los otros tributos superan el total del comprobante.");
  }

  return {
    fecha: fecha(d.fecha, "La fecha"),
    tipoCodigo: tipo.codigo,
    tipo: tipo.nombre,
    letra: tipo.letra,
    notaCredito: tipo.notaCredito,
    ...numeracion(d, tipo.codigo, actual),
    cae: textoOpcional(d.cae, "El CAE", { max: 20 }),
    proveedorCuit,
    proveedorNombre,
    alicuotas,
    netoGravado,
    noGravado,
    exento,
    totalIva,
    otrosTributos,
    ...clasificarPercepciones(otrosTributos, percepcionIva, percepcionIibb),
    total,
    ...(await destinoYMaquina(d, userId)),
    descripcion: textoOpcional(d.descripcion, "La descripción", { max: 300 }),
    observaciones: textoOpcional(d.observaciones, "Las observaciones"),
    enlaceCorreo: enlaceOpcional(d.enlaceCorreo, "Link al correo"),
  };
};

/** Busca el proveedor por CUIT (o por nombre si no hay CUIT) y lo crea si no existe. */
export const asegurarProveedor = async (userId: string, cuit: string, razonSocial: string) => {
  const filtro = cuit ? { userId, cuit } : { userId, cuit: "", razonSocial };
  const existente = await Proveedor.findOne(filtro).select("_id").lean<{ _id: Types.ObjectId }>();
  if (existente) return existente._id;
  const nuevo = await Proveedor.create({ userId, cuit, razonSocial });
  return nuevo._id;
};

/** Duplicado: mismo emisor, tipo, punto de venta y número. */
// Sin CUIT se compara también el nombre del proveedor.
// Un ticket sin número se considera repetido si coincide comercio, fecha y total.
export const existeCompra = (userId: string, c: { proveedorCuit: string; proveedorNombre: string; tipoCodigo: number; puntoVenta: number; numero: number; sinNumero?: boolean; fecha?: Date; total?: number }, excluirId?: string) =>
  c.sinNumero
    ? Compra.exists({ userId, sinNumero: true, proveedorNombre: c.proveedorNombre, fecha: c.fecha, total: c.total, ...(excluirId ? { _id: { $ne: excluirId } } : {}) })
    : Compra.exists({
    userId, proveedorCuit: c.proveedorCuit, tipoCodigo: c.tipoCodigo, puntoVenta: c.puntoVenta, numero: c.numero,
    ...(c.proveedorCuit ? {} : { proveedorNombre: c.proveedorNombre }),
    ...(excluirId ? { _id: { $ne: excluirId } } : {}),
  });

/** Compras con percepciones (otros tributos) que todavía no se dijo si son de IVA o de IIBB. */
export const FILTRO_PERCEPCIONES_SIN_CLASIFICAR = {
  $expr: { $gt: [{ $subtract: [{ $subtract: ["$otrosTributos", { $ifNull: ["$percepcionIva", 0] }] }, { $ifNull: ["$percepcionIibb", 0] }] }, 0.009] },
};
