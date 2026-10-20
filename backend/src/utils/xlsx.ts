import { inflateRawSync } from "zlib";
import { DatosInvalidosError } from "./validation";

// Lector mínimo de archivos .xlsx (sin dependencias): devuelve los valores de cada hoja.
// Solo lee valores guardados (no recalcula fórmulas). Suficiente para importar planillas.

export type Celda = string | number | boolean | null;
export type Hojas = Record<string, Celda[][]>;

const LIMITE_ENTRADA = 20 * 1024 * 1024;

/** Lee las entradas del ZIP desde el directorio central. */
const leerZip = (buf: Buffer) => {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new DatosInvalidosError("El archivo no es un Excel (.xlsx) válido.");
  const total = buf.readUInt16LE(eocd + 10);
  let ptr = buf.readUInt32LE(eocd + 16);
  const entradas = new Map<string, () => Buffer>();
  for (let n = 0; n < total; n++) {
    if (buf.readUInt32LE(ptr) !== 0x02014b50) throw new DatosInvalidosError("El archivo Excel está dañado.");
    const metodo = buf.readUInt16LE(ptr + 10);
    const comprimido = buf.readUInt32LE(ptr + 20);
    const original = buf.readUInt32LE(ptr + 24);
    const largoNombre = buf.readUInt16LE(ptr + 28);
    const largoExtra = buf.readUInt16LE(ptr + 30);
    const largoComentario = buf.readUInt16LE(ptr + 32);
    const local = buf.readUInt32LE(ptr + 42);
    const nombre = buf.toString("utf8", ptr + 46, ptr + 46 + largoNombre);
    entradas.set(nombre, () => {
      if (original > LIMITE_ENTRADA) throw new DatosInvalidosError("El archivo Excel es demasiado grande.");
      const inicio = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const datos = buf.subarray(inicio, inicio + comprimido);
      if (metodo === 0) return datos;
      if (metodo === 8) return inflateRawSync(datos, { maxOutputLength: LIMITE_ENTRADA });
      throw new DatosInvalidosError("El archivo Excel usa una compresión no soportada.");
    });
    ptr += 46 + largoNombre + largoExtra + largoComentario;
  }
  return entradas;
};

const decodificar = (texto: string) =>
  texto
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&");

/** Texto de un nodo con uno o varios <t> (texto enriquecido). */
const textoDe = (xml: string) => decodificar([...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(""));

const columna = (ref: string) => {
  const letras = ref.replace(/\d+/g, "");
  let n = 0;
  for (const letra of letras) n = n * 26 + (letra.charCodeAt(0) - 64);
  return n - 1;
};

export const leerXlsx = (buf: Buffer): Hojas => {
  const zip = leerZip(buf);
  const leer = (ruta: string) => zip.get(ruta)?.().toString("utf8");
  const workbook = leer("xl/workbook.xml");
  const rels = leer("xl/_rels/workbook.xml.rels");
  if (!workbook || !rels) throw new DatosInvalidosError("El archivo no es un Excel (.xlsx) válido.");

  const destinos = new Map([...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => {
    const id = /Id="([^"]+)"/.exec(m[0])?.[1] ?? "";
    const target = /Target="([^"]+)"/.exec(m[0])?.[1] ?? "";
    return [id, target.startsWith("/") ? target.slice(1) : `xl/${target}`];
  }));

  const compartidos: string[] = [];
  const sst = leer("xl/sharedStrings.xml");
  if (sst) for (const m of sst.matchAll(/<si>([\s\S]*?)<\/si>/g)) compartidos.push(textoDe(m[1]));

  const hojas: Hojas = {};
  for (const m of workbook.matchAll(/<sheet\b[^>]*>/g)) {
    const nombre = decodificar(/name="([^"]+)"/.exec(m[0])?.[1] ?? "");
    const rid = /r:id="([^"]+)"/.exec(m[0])?.[1] ?? "";
    const xml = leer(destinos.get(rid) ?? "");
    if (!xml) continue;
    const filas: Celda[][] = [];
    for (const fila of xml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
      const numero = Number(/r="(\d+)"/.exec(fila[1])?.[1] ?? filas.length + 1) - 1;
      const valores: Celda[] = [];
      for (const c of fila[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attrs = c[1];
        const cuerpo = c[2] ?? "";
        const ref = /r="([A-Z]+\d+)"/.exec(attrs)?.[1];
        const tipo = /t="([^"]+)"/.exec(attrs)?.[1] ?? "n";
        const v = /<v>([\s\S]*?)<\/v>/.exec(cuerpo)?.[1];
        let valor: Celda = null;
        if (tipo === "inlineStr") valor = textoDe(cuerpo);
        else if (v === undefined) valor = null;
        else if (tipo === "s") valor = compartidos[Number(v)] ?? null;
        else if (tipo === "str") valor = decodificar(v);
        else if (tipo === "b") valor = v === "1";
        else valor = Number(v);
        if (typeof valor === "string") valor = valor.trim() || null;
        valores[ref ? columna(ref) : valores.length] = valor;
      }
      filas[numero] = Array.from(valores, (x) => x ?? null);
    }
    hojas[nombre] = Array.from(filas, (x) => x ?? []);
  }
  return hojas;
};
