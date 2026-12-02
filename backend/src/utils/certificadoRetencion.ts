import { leerTextoPdf, type LineaPdf } from "./pdfTexto";

// Lector de certificados de retención en PDF (los que entrega el cliente con cada orden de pago:
// Ganancias RG 830, IVA RG 2854, Ingresos Brutos DGR Tucumán, SUSS).
// El PDF trae dos copias iguales lado a lado (original y duplicado): se lee solo la izquierda.
// No calcula nada: toma los importes tal como figuran en el certificado.

export type ImpuestoCertificado = "Ganancias" | "IVA" | "IIBB" | "SUSS";

export interface RenglonCertificado {
  regimen: string;
  factura: string;
  baseImponible: number | null;
  retencion: number;
}

export interface CertificadoLeido {
  impuesto: ImpuestoCertificado;
  numero: string;
  fecha: string; // AAAA-MM-DD
  agente: { nombre: string; cuit: string };
  sujeto: { nombre: string; cuit: string };
  ordenPago: string;
  importeOrdenPago: number | null;
  renglones: RenglonCertificado[];
  baseImponible: number | null;
  retencion: number;
}

export class CertificadoIlegibleError extends Error {}

/** "$ 1927517.89", "$1927517,89", "$ 1.927.517,89" → 1927517.89 */
export const importeCertificado = (texto: string) => {
  let s = texto.replace(/[$\s]/g, "");
  if (!/^-?[\d.,]+$/.test(s)) return null;
  const ultimoPunto = s.lastIndexOf(".");
  const ultimaComa = s.lastIndexOf(",");
  const decimal = ultimaComa > ultimoPunto ? "," : ".";
  const partes = s.split(decimal);
  if (partes.length > 1 && partes[partes.length - 1].length <= 2) {
    const dec = partes.pop()!;
    s = partes.join("").replace(/[.,]/g, "") + "." + dec;
  } else s = s.replace(/[.,]/g, "");
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
};

const fechaIso = (ddmmaaaa: string) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(ddmmaaaa);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : "";
};

const soloDigitos = (s: string) => s.replace(/\D/g, "");
const esImporte = (t: string) => /^\$\s*-?[\d.,]+$/.test(t.trim());

/** Líneas de la copia izquierda de la primera página. */
const lineasIzquierda = (paginas: LineaPdf[][]): LineaPdf[] => {
  const pagina = paginas[0] ?? [];
  const xs = pagina.flatMap((l) => l.partes.map((p) => p.x));
  const maxX = xs.length ? Math.max(...xs) : 0;
  // Si el texto llega a más de ~1,6 veces el ancho de una copia, hay dos copias: se corta al medio.
  const mitad = maxX > 600 ? maxX / 2 : Infinity;
  return pagina
    .map((l) => {
      const partes = l.partes.filter((p) => p.x < mitad);
      return { y: l.y, partes, texto: partes.map((p) => p.texto.trim()).join(" ").replace(/\s+/g, " ").trim() };
    })
    .filter((l) => l.partes.length);
};

/** Valor que sigue a una etiqueta en la misma línea ("CUIT: 33-..." → "33-..."). */
const valorDe = (linea: LineaPdf, etiqueta: RegExp) => {
  const i = linea.partes.findIndex((p) => etiqueta.test(p.texto));
  if (i < 0) return "";
  const resto = linea.partes[i].texto.replace(etiqueta, "").trim();
  return resto || (linea.partes[i + 1]?.texto.trim() ?? "");
};

export const leerCertificadoRetencion = (pdf: Buffer): CertificadoLeido => {
  let paginas: LineaPdf[][];
  try {
    paginas = leerTextoPdf(pdf);
  } catch (e) {
    throw new CertificadoIlegibleError(e instanceof Error ? e.message : "No se pudo leer el PDF.");
  }
  const lineas = lineasIzquierda(paginas);
  const todo = lineas.map((l) => l.texto).join("\n");
  if (!/CERTIFICADO\s+DE\s+RETENCI[OÓ]N/i.test(todo)) throw new CertificadoIlegibleError("No parece un certificado de retención.");

  const titulo = lineas.find((l) => /CERTIFICADO\s+DE\s+RETENCI[OÓ]N/i.test(l.texto))?.texto ?? "";
  const impuesto: ImpuestoCertificado | null = /ganancias/i.test(titulo) ? "Ganancias"
    : /ingresos\s+brutos|IIBB/i.test(titulo) ? "IIBB"
    : /\bIVA\b|valor\s+agregado/i.test(titulo) ? "IVA"
    : /SUSS|seguridad\s+social/i.test(titulo) ? "SUSS"
    : null;
  if (!impuesto) throw new CertificadoIlegibleError("No se reconoce de qué impuesto es el certificado.");

  const numero = /Comprobante\s+Nro\.?:?\s*([\d-]+)/i.exec(todo)?.[1] ?? "";
  const fecha = fechaIso(/Fecha:?\s*(\d{2}\/\d{2}\/\d{4})/i.exec(todo)?.[1] ?? "");

  // Agente (quien retiene) y sujeto (la empresa): cada bloque desde su título hasta el siguiente.
  const iAgente = lineas.findIndex((l) => /Agente\s+de\s+Retenci/i.test(l.texto));
  const iSujeto = lineas.findIndex((l) => /Sujeto\s+Pasible/i.test(l.texto));
  const iDatos = lineas.findIndex((l) => /Datos\s+de\s+la\s+Retenci/i.test(l.texto));
  const bloque = (desde: number, hasta: number) => (desde < 0 ? [] : lineas.slice(desde + 1, hasta > desde ? hasta : undefined));
  const persona = (ls: LineaPdf[]) => ({
    nombre: ls.map((l) => valorDe(l, /^Apellido y Nombre o Raz[oó]n Social:?/i)).find(Boolean) ?? "",
    cuit: soloDigitos(ls.map((l) => valorDe(l, /^CUIT:?/i)).find(Boolean) ?? ""),
  });
  const agente = persona(bloque(iAgente, iSujeto));
  const sujeto = persona(bloque(iSujeto, iDatos));

  const ordenPago = /(?:Orden\s+de\s+Pago(?:\s+Nro\.?)?|origina\s+la\s+retenci[oó]n):?\s*(?:Orden\s+de\s+Pago\s+Nro\.?\s*)?([A-Z]-\d{3,5}-\d{6,8})/i.exec(todo)?.[1] ?? "";
  const importeOrdenPago = importeCertificado(/Importe\s+Orden\s+de\s+Pago:?\s*(\$\s*[\d.,]+)/i.exec(todo)?.[1] ?? "");

  // Tabla: encabezado con "Régimen" y "Retención Practicada"; los renglones se leen por columna.
  const iEnc = lineas.findIndex((l) => /R[eé]gimen/i.test(l.texto) && /Retenci[oó]n\s+Practicada/i.test(l.texto));
  if (iEnc < 0) throw new CertificadoIlegibleError("No se encontró el detalle de la retención.");
  const enc = lineas[iEnc];
  const xDe = (re: RegExp) => enc.partes.find((p) => re.test(p.texto))?.x;
  const xRet = xDe(/Retenci[oó]n\s+Practicada/i)!;
  const xBase = xDe(/Base\s+Imponible/i);
  const xFactura = xDe(/^Factura/i);
  const cercano = (l: LineaPdf, x: number | undefined) => {
    if (x === undefined) return undefined;
    const montos = l.partes.filter((p) => esImporte(p.texto));
    return montos.reduce<(typeof montos)[number] | undefined>((mejor, p) => (!mejor || Math.abs(p.x - x) < Math.abs(mejor.x - x) ? p : mejor), undefined);
  };
  const renglones: RenglonCertificado[] = [];
  for (const l of lineas.slice(iEnc + 1)) {
    if (/Total|Firma|Recib/i.test(l.texto)) break;
    const montos = l.partes.filter((p) => esImporte(p.texto));
    const primero = l.partes[0];
    // Renglón: empieza con el nombre del régimen (no con un importe) y trae al menos dos importes.
    if (!primero || esImporte(primero.texto) || montos.length < 2) continue;
    const ret = cercano(l, xRet);
    const base = cercano(l, xBase);
    const factura = xFactura !== undefined ? l.partes.find((p) => !esImporte(p.texto) && Math.abs(p.x - xFactura) < 40)?.texto.trim() ?? "" : "";
    const retencion = ret ? importeCertificado(ret.texto) : null;
    if (retencion === null) continue;
    renglones.push({ regimen: primero.texto.trim(), factura, baseImponible: base && base !== ret ? importeCertificado(base.texto) : null, retencion });
  }
  if (!renglones.length) throw new CertificadoIlegibleError("No se encontró el importe retenido.");
  const retencion = Math.round(renglones.reduce((s, r) => s + r.retencion, 0) * 100) / 100;
  const bases = renglones.map((r) => r.baseImponible);
  const baseImponible = bases.every((b) => b !== null) ? Math.round((bases as number[]).reduce((s, b) => s + b, 0) * 100) / 100 : null;

  // Control: si el certificado informa un total, tiene que coincidir con la suma de los renglones.
  const total = /Total\s+Retenciones:?\s*(\$\s*[\d.,]+)/i.exec(todo)?.[1];
  if (total && Math.abs((importeCertificado(total) ?? 0) - retencion) > 0.01)
    throw new CertificadoIlegibleError(`El total del certificado (${total}) no coincide con la suma de sus renglones.`);

  if (!numero || !fecha || !ordenPago) throw new CertificadoIlegibleError("Faltan datos en el certificado (número, fecha u orden de pago).");
  return { impuesto, numero, fecha, agente, sujeto, ordenPago, importeOrdenPago, renglones, baseImponible, retencion };
};
