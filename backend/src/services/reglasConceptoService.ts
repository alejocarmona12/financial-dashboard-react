import { Types } from "mongoose";
import ReglaConcepto, { TIPOS_REGLA } from "../Models/ReglaConcepto";
import MovimientoBancario from "../Models/MovimientoBancario";
import Combustible from "../Models/Combustible";
import Compra from "../Models/Compra";
import { DatosInvalidosError, digitosCuit, opcion, round2, texto, textoOpcional } from "../utils/validation";

// Reglas "palabra del concepto → a qué corresponde" y el cuadro de gastos por destino.

export type Regla = { _id: Types.ObjectId; palabra: string; tipo: (typeof TIPOS_REGLA)[number]; destino: string; proveedorCuit: string; proveedorNombre: string; nota: string };

const sinAcentos = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Texto que escribió el usuario en la transferencia ("TRANSF 20... VAR amarok" → "amarok"). */
export const referenciaDe = (concepto: string) => /\bVAR\s+(.+)$/i.exec(concepto)?.[1]?.trim() ?? "";

/** Regla que corresponde a un concepto: la palabra tiene que estar al principio de alguna palabra del texto. */
export const reglaPara = (concepto: string, reglas: Regla[]) => {
  const ref = sinAcentos(referenciaDe(concepto));
  if (!ref) return undefined;
  const palabras = ref.split(/[^a-z0-9]+/).filter(Boolean);
  // La regla más larga gana ("maquinas" antes que "maq").
  return [...reglas].sort((a, b) => b.palabra.length - a.palabra.length).find((r) => palabras.some((p) => p.startsWith(sinAcentos(r.palabra))));
};

export const listarReglas = (userId: string) => ReglaConcepto.find({ userId }).sort({ tipo: 1, palabra: 1 }).lean<Regla[]>();

const validar = async (userId: string, datos: Record<string, unknown>) => {
  const palabra = sinAcentos(texto(datos.palabra, "La palabra", { max: 40 })).replace(/[^a-z0-9]/g, "");
  if (palabra.length < 3) throw new DatosInvalidosError("La palabra tiene que tener al menos 3 letras.");
  const tipo = opcion(datos.tipo, TIPOS_REGLA, "El tipo");
  const destino = tipo === "destino" ? texto(datos.destino, "El destino", { max: 60 }) : textoOpcional(datos.destino, "El destino", { max: 60 });
  let proveedorCuit = "";
  let proveedorNombre = "";
  if (tipo === "proveedor") {
    proveedorCuit = digitosCuit(datos.proveedorCuit);
    if (proveedorCuit.length !== 11) throw new DatosInvalidosError("Elegí el proveedor.");
    const compra = await Compra.findOne({ userId, proveedorCuit: { $in: [proveedorCuit, `${proveedorCuit.slice(0, 2)}-${proveedorCuit.slice(2, 10)}-${proveedorCuit.slice(10)}`] } }).select("proveedorNombre").lean<{ proveedorNombre: string }>();
    proveedorNombre = compra?.proveedorNombre ?? textoOpcional(datos.proveedorNombre, "El nombre", { max: 150 });
  }
  return { palabra, tipo, destino, proveedorCuit, proveedorNombre, nota: textoOpcional(datos.nota, "La nota", { max: 200 }) };
};

export const guardarRegla = async (userId: string, datos: Record<string, unknown>, id?: string) => {
  const campos = await validar(userId, datos);
  try {
    if (id) {
      const r = await ReglaConcepto.findOneAndUpdate({ _id: id, userId }, { $set: campos }, { new: true });
      if (!r) throw new DatosInvalidosError("No se encontró la palabra.");
      return r;
    }
    return await ReglaConcepto.create({ ...campos, userId });
  } catch (e) {
    if ((e as { code?: number }).code === 11000) throw new DatosInvalidosError(`La palabra "${campos.palabra}" ya está cargada.`);
    throw e;
  }
};

export const borrarRegla = async (userId: string, id: string) => {
  const r = await ReglaConcepto.findOneAndDelete({ _id: id, userId });
  if (!r) throw new DatosInvalidosError("No se encontró la palabra.");
};

/** Cuánto se gastó por destino en el año: transferencias con palabra + combustible del vehículo. */
export const gastosPorDestino = async (userIdRaw: string, anio: number) => {
  const userId = new Types.ObjectId(userIdRaw);
  const rango = { $gte: new Date(Date.UTC(anio, 0, 1)), $lt: new Date(Date.UTC(anio + 1, 0, 1)) };
  const [reglas, pagos, cargas] = await Promise.all([
    listarReglas(userIdRaw),
    MovimientoBancario.find({ userId, importe: { $lt: 0 }, categoria: "transferencia", fecha: rango }).select("fecha concepto importe").lean<Array<{ fecha: Date; concepto: string; importe: number }>>(),
    Combustible.find({ userId, fecha: rango }).select("equipo tipo total").lean<Array<{ equipo: string; tipo: string; total: number }>>(),
  ]);

  const destinos = new Map<string, { destino: string; transferencias: number; pagos: number; combustible: number; cargas: number; porMes: number[] }>();
  const del = (nombre: string) => {
    const d = destinos.get(nombre) ?? { destino: nombre, transferencias: 0, pagos: 0, combustible: 0, cargas: 0, porMes: Array(12).fill(0) };
    destinos.set(nombre, d);
    return d;
  };
  const sinAsignar = new Map<string, { palabra: string; pagos: number; importe: number; ejemplo: string }>();
  let sinTexto = { pagos: 0, importe: 0 };

  for (const m of pagos) {
    const importe = round2(-m.importe);
    const regla = reglaPara(m.concepto, reglas);
    if (regla) {
      const nombre = regla.tipo === "destino" ? regla.destino : regla.tipo === "proveedor" ? (regla.destino || regla.proveedorNombre) : "";
      if (!nombre) continue; // sinFactura sin destino: no es un gasto a agrupar
      const d = del(nombre);
      d.transferencias = round2(d.transferencias + importe);
      d.pagos++;
      d.porMes[m.fecha.getUTCMonth()] = round2(d.porMes[m.fecha.getUTCMonth()] + importe);
      continue;
    }
    const ref = referenciaDe(m.concepto);
    if (!ref) {
      sinTexto = { pagos: sinTexto.pagos + 1, importe: round2(sinTexto.importe + importe) };
      continue;
    }
    const palabra = sinAcentos(ref).split(/[^a-z0-9]+/).filter(Boolean)[0] ?? ref;
    const s = sinAsignar.get(palabra) ?? { palabra, pagos: 0, importe: 0, ejemplo: m.concepto };
    s.pagos++;
    s.importe = round2(s.importe + importe);
    sinAsignar.set(palabra, s);
  }

  // Combustible: se suma al destino cuyo nombre aparece en el equipo (ej. "Amarok"); las podadoras, al destino de máquinas.
  const destinoMaquinas = reglas.find((r) => r.tipo === "destino" && /maquina/i.test(sinAcentos(r.destino) + " " + r.palabra))?.destino;
  for (const c of cargas) {
    const equipo = sinAcentos(c.equipo);
    const regla = reglas.find((r) => r.tipo === "destino" && (equipo.includes(sinAcentos(r.destino)) || equipo.includes(sinAcentos(r.palabra))));
    const nombre = regla?.destino ?? (c.tipo === "maquina" ? destinoMaquinas : undefined);
    if (!nombre) continue;
    const d = del(nombre);
    d.combustible = round2(d.combustible + c.total);
    d.cargas++;
  }

  return {
    anio,
    destinos: [...destinos.values()].map((d) => ({ ...d, total: round2(d.transferencias + d.combustible) })).sort((a, b) => b.total - a.total),
    sinAsignar: [...sinAsignar.values()].sort((a, b) => b.importe - a.importe),
    sinTexto,
  };
};
