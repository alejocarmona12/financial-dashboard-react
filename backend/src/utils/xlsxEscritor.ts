import { deflateRawSync } from "zlib";

// Generador mínimo de archivos .xlsx (sin dependencias): varias hojas con encabezado
// fijo, filtros, anchos de columna, formatos de moneda y fecha, y fila de totales.

export type FormatoColumna = "texto" | "moneda" | "fecha" | "numero";
export type ValorCelda = string | number | Date | null | undefined;

export interface Columna {
  titulo: string;
  formato?: FormatoColumna;
  ancho?: number;
  /** Suma la columna en la fila de totales (solo moneda/número). */
  sumar?: boolean;
}

export interface Hoja {
  nombre: string;
  titulo?: string;
  subtitulo?: string;
  columnas: Columna[];
  filas: ValorCelda[][];
  /** Agrega una fila "Total" al final con las columnas marcadas para sumar. */
  totales?: boolean;
  /** Notas al pie (texto). */
  notas?: string[];
}

// ── ZIP ─────────────────────────────────────────────────────────────────────
const TABLA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (buf: Buffer) => {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = TABLA_CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

const zip = (archivos: Array<{ nombre: string; contenido: string }>) => {
  const locales: Buffer[] = [];
  const centrales: Buffer[] = [];
  let offset = 0;
  for (const a of archivos) {
    const nombre = Buffer.from(a.nombre, "utf8");
    const datos = Buffer.from(a.contenido, "utf8");
    const comprimido = deflateRawSync(datos);
    const crc = crc32(datos);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // nombres en UTF-8
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt32LE(0, 10); // hora y fecha
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comprimido.length, 18);
    local.writeUInt32LE(datos.length, 22);
    local.writeUInt16LE(nombre.length, 26);
    local.writeUInt16LE(0, 28);
    locales.push(local, nombre, comprimido);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(0, 12);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(comprimido.length, 20);
    central.writeUInt32LE(datos.length, 24);
    central.writeUInt16LE(nombre.length, 28);
    central.writeUInt32LE(offset, 42);
    centrales.push(central, nombre);
    offset += 30 + nombre.length + comprimido.length;
  }
  const tamCentral = centrales.reduce((s, b) => s + b.length, 0);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(archivos.length, 8);
  fin.writeUInt16LE(archivos.length, 10);
  fin.writeUInt32LE(tamCentral, 12);
  fin.writeUInt32LE(offset, 16);
  return Buffer.concat([...locales, ...centrales, fin]);
};

// ── XLSX ────────────────────────────────────────────────────────────────────
const esc = (t: string) =>
  t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");

const letra = (i: number) => {
  let s = "";
  let n = i + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
};

// Estilos (índices de cellXfs): 0 normal, 1 encabezado, 2 moneda, 3 fecha, 4 total moneda,
// 5 título, 6 total texto, 7 número, 8 nota, 9 subtítulo.
const ESTILO = { normal: 0, encabezado: 1, moneda: 2, fecha: 3, totalMoneda: 4, titulo: 5, totalTexto: 6, numero: 7, nota: 8, subtitulo: 9 } as const;

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00;[Red]-#,##0.00"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts>
<fonts count="5"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font><font><i/><sz val="10"/><color rgb="FF666666"/><name val="Calibri"/></font><font><sz val="10"/><color rgb="FF444444"/><name val="Calibri"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE3EAD5"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF2F2F2"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top style="thin"><color rgb="FF999999"/></top><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="10">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"><alignment wrapText="1" vertical="center"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="164" fontId="1" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="1" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

const serialExcel = (d: Date) => d.getTime() / 86400000 + 25569;

const celda = (ref: string, v: ValorCelda, estilo: number) => {
  if (v === null || v === undefined || v === "") return estilo ? `<c r="${ref}" s="${estilo}"/>` : "";
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? "" : `<c r="${ref}" s="${ESTILO.fecha}"><v>${Math.floor(serialExcel(v))}</v></c>`;
  if (typeof v === "number") return Number.isFinite(v) ? `<c r="${ref}" s="${estilo}"><v>${Math.round(v * 100) / 100}</v></c>` : "";
  return `<c r="${ref}" s="${estilo}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
};

const estiloDe = (f?: FormatoColumna) => (f === "moneda" ? ESTILO.moneda : f === "fecha" ? ESTILO.fecha : f === "numero" ? ESTILO.numero : ESTILO.normal);

const hojaXml = (h: Hoja) => {
  const filas: string[] = [];
  let r = 0;
  const ultimaCol = letra(Math.max(0, h.columnas.length - 1));
  if (h.titulo) filas.push(`<row r="${++r}">${celda(`A${r}`, h.titulo, ESTILO.titulo)}</row>`);
  if (h.subtitulo) filas.push(`<row r="${++r}">${celda(`A${r}`, h.subtitulo, ESTILO.subtitulo)}</row>`);
  if (h.titulo || h.subtitulo) r++; // fila en blanco
  const filaEncabezado = ++r;
  filas.push(`<row r="${r}" ht="30" customHeight="1">${h.columnas.map((c, i) => celda(`${letra(i)}${r}`, c.titulo, ESTILO.encabezado)).join("")}</row>`);
  const primeraDato = r + 1;
  for (const f of h.filas) {
    r++;
    filas.push(`<row r="${r}">${h.columnas.map((c, i) => celda(`${letra(i)}${r}`, f[i], estiloDe(c.formato))).join("")}</row>`);
  }
  const ultimaDato = r;
  if (h.totales && h.filas.length) {
    r++;
    filas.push(`<row r="${r}">${h.columnas.map((c, i) => {
      const ref = `${letra(i)}${r}`;
      if (i === 0) return celda(ref, "Total", ESTILO.totalTexto);
      if (!c.sumar) return `<c r="${ref}" s="${ESTILO.totalTexto}"/>`;
      const suma = h.filas.reduce((s, f) => s + (typeof f[i] === "number" ? (f[i] as number) : 0), 0);
      return `<c r="${ref}" s="${ESTILO.totalMoneda}"><f>SUBTOTAL(9,${letra(i)}${primeraDato}:${letra(i)}${ultimaDato})</f><v>${Math.round(suma * 100) / 100}</v></c>`;
    }).join("")}</row>`);
  }
  if (h.notas?.length) {
    r++;
    for (const n of h.notas) filas.push(`<row r="${++r}">${celda(`A${r}`, n, ESTILO.nota)}</row>`);
  }
  const cols = h.columnas.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.ancho ?? (c.formato === "moneda" ? 15 : c.formato === "fecha" ? 11 : 18)}" customWidth="1"/>`).join("");
  const filtro = h.filas.length ? `<autoFilter ref="A${filaEncabezado}:${ultimaCol}${ultimaDato}"/>` : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetViews><sheetView workbookViewId="0"><pane ySplit="${filaEncabezado}" topLeftCell="A${filaEncabezado + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>${cols}</cols><sheetData>${filas.join("")}</sheetData>${filtro}
<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;
};

const nombreHoja = (n: string, usados: Set<string>) => {
  let base = n.replace(/[[\]:*?/\\]/g, " ").slice(0, 31).trim() || "Hoja";
  let nombre = base;
  for (let i = 2; usados.has(nombre.toLowerCase()); i++) nombre = `${base.slice(0, 28)} ${i}`;
  usados.add(nombre.toLowerCase());
  return nombre;
};

/** Arma el archivo .xlsx con las hojas indicadas. */
export const crearXlsx = (hojas: Hoja[]): Buffer => {
  const usados = new Set<string>();
  const nombres = hojas.map((h) => nombreHoja(h.nombre, usados));
  return zip([
    {
      nombre: "[Content_Types].xml",
      contenido: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`,
    },
    { nombre: "_rels/.rels", contenido: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    {
      nombre: "xl/workbook.xml",
      contenido: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${nombres.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
    },
    {
      nombre: "xl/_rels/workbook.xml.rels",
      contenido: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${hojas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    },
    { nombre: "xl/styles.xml", contenido: STYLES },
    ...hojas.map((h, i) => ({ nombre: `xl/worksheets/sheet${i + 1}.xml`, contenido: hojaXml(h) })),
  ]);
};
