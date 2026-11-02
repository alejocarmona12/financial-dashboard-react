import { inflateSync } from "zlib";

// Lector mínimo de texto de PDF, sin dependencias. Alcanza para PDF generados por sistemas
// (resúmenes bancarios, comprobantes): objetos con streams Flate, fuentes con ToUnicode
// (Identity-H de 2 bytes) o WinAnsi de 1 byte, y texto ubicado con Tm/Td.
// No lee PDF escaneados (imágenes) ni cifrados.

export interface TextoUbicado {
  x: number;
  y: number;
  texto: string;
}
export interface LineaPdf {
  y: number;
  partes: TextoUbicado[];
  /** Las partes unidas por espacios, de izquierda a derecha. */
  texto: string;
}

interface Objeto {
  dict: string;
  stream?: Buffer;
}

const leerObjetos = (pdf: Buffer) => {
  const texto = pdf.toString("latin1");
  const objetos = new Map<number, Objeto>();
  const re = /(\d+)\s+\d+\s+obj\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(texto))) {
    const inicio = m.index + m[0].length;
    const fin = texto.indexOf("endobj", inicio);
    if (fin < 0) break;
    const cuerpo = texto.slice(inicio, fin);
    const s = cuerpo.search(/stream\r?\n/);
    let dict = cuerpo;
    let stream: Buffer | undefined;
    if (s >= 0) {
      dict = cuerpo.slice(0, s);
      const salto = cuerpo.slice(s).match(/^stream\r?\n/)![0].length;
      const desde = inicio + s + salto;
      const hasta = texto.lastIndexOf("endstream", fin);
      let datos = pdf.subarray(desde, hasta);
      if (/\/FlateDecode/.test(dict)) {
        try {
          datos = inflateSync(datos);
        } catch {
          datos = Buffer.alloc(0);
        }
      }
      stream = datos;
    }
    objetos.set(Number(m[1]), { dict, stream });
    re.lastIndex = fin;
  }
  return objetos;
};

/** Valor de una clave del diccionario: referencia (número de objeto), nombre, o subdiccionario en texto. */
const ref = (dict: string, clave: string) => {
  const m = new RegExp(`/${clave}\\s+(\\d+)\\s+\\d+\\s+R`).exec(dict);
  return m ? Number(m[1]) : undefined;
};

/** Extrae el subdiccionario << ... >> que sigue a /clave (respetando anidamiento). */
const subdict = (dict: string, clave: string) => {
  const i = dict.search(new RegExp(`/${clave}\\s*<<`));
  if (i < 0) return undefined;
  let p = dict.indexOf("<<", i);
  let nivel = 0;
  for (let j = p; j < dict.length - 1; j++) {
    if (dict[j] === "<" && dict[j + 1] === "<") { nivel++; j++; }
    else if (dict[j] === ">" && dict[j + 1] === ">") { nivel--; j++; if (nivel === 0) return dict.slice(p + 2, j - 1); }
  }
  return undefined;
};

interface Fuente {
  bytes: 1 | 2;
  mapa: Map<number, string>;
}

const hexATexto = (hex: string) => {
  let s = "";
  for (let i = 0; i + 4 <= hex.length; i += 4) s += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16));
  if (hex.length % 4 === 2) s += String.fromCharCode(parseInt(hex.slice(-2), 16));
  return s;
};

const leerCMap = (cmap: string) => {
  const mapa = new Map<number, string>();
  for (const bloque of cmap.match(/beginbfchar([\s\S]*?)endbfchar/g) ?? [])
    for (const [, a, b] of bloque.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) mapa.set(parseInt(a, 16), hexATexto(b));
  for (const bloque of cmap.match(/beginbfrange([\s\S]*?)endbfrange/g) ?? []) {
    for (const [, a, b, resto] of bloque.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<[0-9a-fA-F]+>|\[[^\]]*\])/g)) {
      const desde = parseInt(a, 16), hasta = parseInt(b, 16);
      if (resto.startsWith("[")) {
        const lista = [...resto.matchAll(/<([0-9a-fA-F]+)>/g)].map((x) => hexATexto(x[1]));
        lista.forEach((t, k) => mapa.set(desde + k, t));
      } else {
        const base = resto.slice(1, -1);
        const inicio = parseInt(base, 16);
        for (let c = desde; c <= hasta && c - desde < 65536; c++) mapa.set(c, hexATexto((inicio + c - desde).toString(16).padStart(base.length, "0")));
      }
    }
  }
  return mapa;
};

// WinAnsi: igual a Latin-1 salvo 0x80–0x9F; para resúmenes alcanza con los más comunes.
const WIN_ANSI: Record<number, string> = { 0x80: "€", 0x91: "‘", 0x92: "’", 0x93: "“", 0x94: "”", 0x96: "–", 0x97: "—" };

const decodificar = (bytes: number[], fuente?: Fuente) => {
  let s = "";
  if (fuente?.bytes === 2) {
    for (let i = 0; i + 1 < bytes.length; i += 2) {
      const c = (bytes[i] << 8) | bytes[i + 1];
      s += fuente.mapa.get(c) ?? "";
    }
  } else {
    for (const b of bytes) s += fuente?.mapa.get(b) ?? WIN_ANSI[b] ?? String.fromCharCode(b);
  }
  return s;
};

/** Tokens del content stream: números, nombres, strings (como bytes), arrays y operadores. */
type Token = { t: "num"; v: number } | { t: "nombre"; v: string } | { t: "str"; v: number[] } | { t: "arr"; v: Token[] } | { t: "op"; v: string };

const tokenizar = (src: Buffer) => {
  let i = 0;
  const n = src.length;
  const esp = (c: number) => c === 32 || c === 10 || c === 13 || c === 9 || c === 12 || c === 0;
  const delim = (c: number) => esp(c) || c === 0x28 || c === 0x29 || c === 0x3c || c === 0x3e || c === 0x5b || c === 0x5d || c === 0x2f || c === 0x25 || c === 0x7b || c === 0x7d;
  const leer = (): Token | null => {
    while (i < n && esp(src[i])) i++;
    if (i >= n) return null;
    const c = src[i];
    if (c === 0x25) { while (i < n && src[i] !== 10 && src[i] !== 13) i++; return leer(); }
    if (c === 0x28) {
      i++;
      const out: number[] = [];
      let nivel = 1;
      while (i < n) {
        const d = src[i++];
        if (d === 0x5c) {
          const e = src[i++];
          const esc: Record<number, number> = { 0x6e: 10, 0x72: 13, 0x74: 9, 0x62: 8, 0x66: 12 };
          if (esc[e] !== undefined) out.push(esc[e]);
          else if (e >= 0x30 && e <= 0x37) {
            let oct = e - 0x30;
            for (let k = 0; k < 2 && src[i] >= 0x30 && src[i] <= 0x37; k++) oct = oct * 8 + (src[i++] - 0x30);
            out.push(oct & 0xff);
          } else if (e === 10 || e === 13) { if (e === 13 && src[i] === 10) i++; }
          else out.push(e);
        } else if (d === 0x28) { nivel++; out.push(d); }
        else if (d === 0x29) { if (--nivel === 0) break; out.push(d); }
        else out.push(d);
      }
      return { t: "str", v: out };
    }
    if (c === 0x3c && src[i + 1] !== 0x3c) {
      i++;
      let hex = "";
      while (i < n && src[i] !== 0x3e) { const ch = String.fromCharCode(src[i++]); if (/[0-9a-fA-F]/.test(ch)) hex += ch; }
      i++;
      if (hex.length % 2) hex += "0";
      const out: number[] = [];
      for (let k = 0; k < hex.length; k += 2) out.push(parseInt(hex.slice(k, k + 2), 16));
      return { t: "str", v: out };
    }
    if (c === 0x3c || c === 0x3e) { i += 2; return { t: "op", v: c === 0x3c ? "<<" : ">>" }; }
    if (c === 0x5b) {
      i++;
      const arr: Token[] = [];
      for (;;) {
        while (i < n && esp(src[i])) i++;
        if (i >= n || src[i] === 0x5d) { i++; break; }
        const tk = leer();
        if (!tk) break;
        arr.push(tk);
      }
      return { t: "arr", v: arr };
    }
    if (c === 0x5d) { i++; return leer(); }
    if (c === 0x2f) {
      i++;
      const ini = i;
      while (i < n && !delim(src[i])) i++;
      return { t: "nombre", v: src.toString("latin1", ini, i) };
    }
    const ini = i;
    while (i < n && !delim(src[i])) i++;
    if (i === ini) { i++; return leer(); }
    const pal = src.toString("latin1", ini, i);
    return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(pal) ? { t: "num", v: Number(pal) } : { t: "op", v: pal };
  };
  const tokens: Token[] = [];
  for (let tk = leer(); tk; tk = leer()) tokens.push(tk);
  return tokens;
};

const textoDePagina = (contenido: Buffer, fuentes: Map<string, Fuente>) => {
  const items: TextoUbicado[] = [];
  let fuente: Fuente | undefined;
  let x = 0, y = 0, lx = 0, ly = 0, interlinea = 0;
  const pila: Token[] = [];
  const num = (k: number) => { const tk = pila[pila.length - k]; return tk?.t === "num" ? tk.v : 0; };
  const agregar = (bytes: number[]) => {
    const t = decodificar(bytes, fuente);
    if (t.trim()) items.push({ x, y, texto: t });
  };
  for (const tk of tokenizar(contenido)) {
    if (tk.t !== "op") { pila.push(tk); continue; }
    switch (tk.v) {
      case "BT": x = lx = 0; y = ly = 0; break;
      case "Tf": { const nombre = pila[pila.length - 2]; fuente = nombre?.t === "nombre" ? fuentes.get(nombre.v) : undefined; break; }
      case "Tm": x = lx = num(2); y = ly = num(1); break;
      case "Td": lx += num(2); ly += num(1); x = lx; y = ly; break;
      case "TD": interlinea = -num(1); lx += num(2); ly += num(1); x = lx; y = ly; break;
      case "TL": interlinea = num(1); break;
      case "T*": ly -= interlinea; x = lx; y = ly; break;
      case "Tj": case "'": case '"': { if (tk.v !== "Tj") { ly -= interlinea; x = lx; y = ly; } const s = pila[pila.length - 1]; if (s?.t === "str") agregar(s.v); break; }
      case "TJ": { const a = pila[pila.length - 1]; if (a?.t === "arr") agregar(a.v.flatMap((e) => (e.t === "str" ? e.v : []))); break; }
    }
    pila.length = 0;
  }
  return items;
};

/** Agrupa los textos en líneas (misma altura, con tolerancia) ordenadas de arriba hacia abajo. */
export const agruparLineas = (items: TextoUbicado[], tolerancia = 2.5): LineaPdf[] => {
  const ordenados = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const lineas: LineaPdf[] = [];
  for (const it of ordenados) {
    const actual = lineas[lineas.length - 1];
    if (actual && Math.abs(actual.y - it.y) <= tolerancia) actual.partes.push(it);
    else lineas.push({ y: it.y, partes: [it], texto: "" });
  }
  for (const l of lineas) {
    l.partes.sort((a, b) => a.x - b.x);
    l.texto = l.partes.map((p) => p.texto.trim()).join(" ").replace(/\s+/g, " ").trim();
  }
  return lineas;
};

/** Devuelve las líneas de texto de cada página del PDF, en orden. */
export const leerTextoPdf = (pdf: Buffer): LineaPdf[][] => {
  if (pdf.subarray(0, 5).toString("latin1") !== "%PDF-") throw new Error("El archivo no es un PDF.");
  if (/\/Encrypt\b/.test(pdf.toString("latin1"))) throw new Error("El PDF está protegido: descargalo sin contraseña.");
  const objetos = leerObjetos(pdf);
  const resolver = (dict: string, clave: string) => {
    const r = ref(dict, clave);
    return r !== undefined ? objetos.get(r)?.dict : subdict(dict, clave);
  };

  // Páginas en el orden del árbol /Pages.
  const raiz = [...objetos.values()].find((o) => /\/Type\s*\/Catalog/.test(o.dict));
  const paginas: Objeto[] = [];
  const recorrer = (num: number | undefined, profundidad = 0) => {
    const o = num !== undefined ? objetos.get(num) : undefined;
    if (!o || profundidad > 30) return;
    if (/\/Type\s*\/Page\b(?!s)/.test(o.dict)) { paginas.push(o); return; }
    const kids = /\/Kids\s*\[([^\]]*)\]/.exec(o.dict)?.[1] ?? "";
    for (const [, k] of kids.matchAll(/(\d+)\s+\d+\s+R/g)) recorrer(Number(k), profundidad + 1);
  };
  recorrer(raiz ? ref(raiz.dict, "Pages") : undefined);
  if (!paginas.length) for (const o of objetos.values()) if (/\/Type\s*\/Page\b(?!s)/.test(o.dict)) paginas.push(o);

  const cacheFuentes = new Map<number, Fuente>();
  const fuenteDe = (num: number): Fuente => {
    const guardada = cacheFuentes.get(num);
    if (guardada) return guardada;
    const dict = objetos.get(num)?.dict ?? "";
    const tu = ref(dict, "ToUnicode");
    const cmap = tu !== undefined ? objetos.get(tu)?.stream?.toString("latin1") : undefined;
    const f: Fuente = { bytes: /\/Subtype\s*\/Type0/.test(dict) ? 2 : 1, mapa: cmap ? leerCMap(cmap) : new Map() };
    cacheFuentes.set(num, f);
    return f;
  };

  return paginas.map((pagina) => {
    const recursos = resolver(pagina.dict, "Resources") ?? "";
    const dictFuentes = resolver(recursos, "Font") ?? "";
    const fuentes = new Map<string, Fuente>();
    for (const [, nombre, num] of dictFuentes.matchAll(/\/([^\s/<>[\]()]+)\s+(\d+)\s+\d+\s+R/g)) fuentes.set(nombre, fuenteDe(Number(num)));
    const lista = /\/Contents\s*\[([^\]]*)\]/.exec(pagina.dict)?.[1];
    const nums = lista ? [...lista.matchAll(/(\d+)\s+\d+\s+R/g)].map((x) => Number(x[1])) : [ref(pagina.dict, "Contents")].filter((x): x is number => x !== undefined);
    const contenido = Buffer.concat(nums.map((k) => objetos.get(k)?.stream ?? Buffer.alloc(0)).flatMap((b) => [b, Buffer.from("\n")]));
    return agruparLineas(textoDePagina(contenido, fuentes));
  });
};

