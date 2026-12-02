import { Types } from "mongoose";
import MovimientoBancario, { type CategoriaMovimiento } from "../Models/MovimientoBancario";
import Compra from "../Models/Compra";
import { Empresa } from "../Models/catalogos";
import { digitosCuit, round2 } from "../utils/validation";
import { listarReglas, reglaPara } from "./reglasConceptoService";

// Pagos del banco ↔ facturas de compra (comprobantes recibidos).
// Responde "¿cada pago que hicimos tiene su factura?" sin inventar nada:
//  1) Pago con factura: el banco trae el CUIT y hay una factura de ese CUIT por el mismo importe (±$1),
//     emitida entre 10 días después y 90 días antes del pago.
//  1b) Propuesta: la misma búsqueda pero sin CUIT (por nombre, o la única factura de ese importe y fecha).
//      Queda para revisar: nunca se da por confirmada sola.
//  2) Pago a un proveedor identificado sin factura del mismo importe (pagos a cuenta o parciales):
//     se compara cuánto se le pagó y cuánto facturó en el año.
//  3) Pago sin factura encontrada. Se marca como alerta solo si pasaron más de N días y supera $X
//     (umbrales configurables): un pago de ayer o un peaje no son un problema.
// No cuenta pagos que no llevan factura: impuestos, sueldos, préstamos, retiros, tarjeta, banco.

const CATEGORIAS_CON_FACTURA: CategoriaMovimiento[] = ["transferencia", "combustible", "compra", "seguro", "otroEgreso"];
const CUIT = /\b(?:20|23|24|27|30|33|34)\d{9}\b/;
const DIA = 86400000;
/** Movimientos entre cuentas propias: no llevan factura. */
const ENTRE_CUENTAS_PROPIAS = /COMPENSACION ENTRE TUS|ENTRE CUENTAS PROPIAS|CTAS? PROPIAS/i;

const normalizar = (s: string) =>
  s.toUpperCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/MERPAGO\*|TRANSF(ERENCIA)?|VAR\b|EGR(ESO)?\b|DB\b/g, " ")
    .replace(/\b(S\.?A\.?S?|S\.?R\.?L\.?|SOC|SOCIEDAD|ANONIMA)\b/g, " ")
    .replace(/[^A-Z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

type Mov = { _id: Types.ObjectId; fecha: Date; concepto: string; importe: number; categoria: string };
type Comp = { _id: Types.ObjectId; fecha: Date; proveedorCuit: string; proveedorNombre: string; tipo: string; puntoVenta?: number; numero?: number; total: number; notaCredito?: boolean };

export type EstadoPago = "conFactura" | "propuesta" | "proveedor" | "sinFactura";
export const UMBRALES_PREDETERMINADOS = { dias: 30, monto: 10000 };

export const pagosYFacturas = async (userIdRaw: string, anio: number, umbrales = UMBRALES_PREDETERMINADOS) => {
  const userId = new Types.ObjectId(userIdRaw);
  const inicio = new Date(Date.UTC(anio, 0, 1));
  const fin = new Date(Date.UTC(anio + 1, 0, 1));
  const cuitPropio = digitosCuit((await Empresa.findOne({ userId }).select("cuit").lean<{ cuit?: string }>())?.cuit);
  const todos = await MovimientoBancario.find({ userId, importe: { $lt: 0 }, categoria: { $in: CATEGORIAS_CON_FACTURA }, fecha: { $gte: inicio, $lt: fin } })
    .select("fecha concepto importe categoria").sort({ fecha: 1, _id: 1 }).lean<Mov[]>();
  const reglas = await listarReglas(userIdRaw);
  const esPropio = (m: Mov) =>
    ENTRE_CUENTAS_PROPIAS.test(m.concepto) || Boolean(cuitPropio && CUIT.exec(m.concepto)?.[0] === cuitPropio) || reglaPara(m.concepto, reglas)?.tipo === "sinFactura";
  const propios = todos.filter(esPropio);
  const pagos = todos.filter((m) => !esPropio(m));
  // Facturas desde 3 meses antes (pagos de enero de facturas de fin del año anterior).
  const compras = await Compra.find({ userId, fecha: { $gte: new Date(inicio.getTime() - 92 * DIA), $lt: fin } })
    .select("fecha proveedorCuit proveedorNombre tipo puntoVenta numero total notaCredito").lean<Comp[]>();

  const digitos = (s: string) => s.replace(/\D/g, "");
  const proveedores = new Map<string, { cuit: string; nombre: string; clave: string }>();
  for (const c of compras) if (digitos(c.proveedorCuit)) proveedores.set(digitos(c.proveedorCuit), { cuit: digitos(c.proveedorCuit), nombre: c.proveedorNombre, clave: normalizar(c.proveedorNombre) });
  const listaProv = [...proveedores.values()].filter((p) => p.clave.length >= 5);

  /** A quién se pagó: por CUIT en el concepto, o por nombre del proveedor dentro del concepto. */
  const proveedorDe = (concepto: string) => {
    const cuit = CUIT.exec(concepto)?.[0];
    if (cuit) return { cuit, nombre: proveedores.get(cuit)?.nombre ?? "", porCuit: true };
    // Palabra cargada por el usuario ("medina" → proveedor): vale como el CUIT.
    const regla = reglaPara(concepto, reglas);
    if (regla?.tipo === "proveedor" && regla.proveedorCuit) return { cuit: regla.proveedorCuit, nombre: regla.proveedorNombre || proveedores.get(regla.proveedorCuit)?.nombre || "", porCuit: true };
    const texto = normalizar(concepto);
    if (texto.length < 4) return null;
    const p = listaProv.find((x) => texto.includes(x.clave) || (texto.length >= 6 && x.clave.includes(texto)));
    return p ? { cuit: p.cuit, nombre: p.nombre, porCuit: false } : null;
  };

  const usadas = new Set<string>();
  const filas = pagos.map((m) => {
    const importe = round2(-m.importe);
    const prov = proveedorDe(m.concepto);
    const candidatas = compras.filter((c) => {
      if (c.notaCredito || usadas.has(String(c._id)) || Math.abs(c.total - importe) > 1) return false;
      const dias = (m.fecha.getTime() - c.fecha.getTime()) / DIA;
      if (dias < -10 || dias > 90) return false;
      return !prov || digitos(c.proveedorCuit) === prov.cuit;
    });
    // Sin proveedor identificado, solo vale si hay una única factura posible.
    const factura = prov ? candidatas.sort((a, b) => Math.abs(m.fecha.getTime() - a.fecha.getTime()) - Math.abs(m.fecha.getTime() - b.fecha.getTime()))[0] : candidatas.length === 1 ? candidatas[0] : undefined;
    if (factura) usadas.add(String(factura._id));
    const estado: EstadoPago = factura ? (prov?.porCuit ? "conFactura" : "propuesta") : prov && proveedores.has(prov.cuit) ? "proveedor" : "sinFactura";
    const antiguedad = Math.floor((Date.now() - m.fecha.getTime()) / DIA);
    return {
      _id: String(m._id),
      fecha: m.fecha,
      concepto: m.concepto,
      categoria: m.categoria,
      importe,
      estado,
      // Alerta solo para pagos sin factura viejos y de monto relevante.
      alerta: estado === "sinFactura" && antiguedad > umbrales.dias && importe > umbrales.monto,
      dias: antiguedad,
      motivo: factura ? (prov?.porCuit ? "Mismo CUIT, importe y fecha" : prov ? "Mismo nombre de proveedor, importe y fecha (sin CUIT): confirmá" : "Única factura de ese importe y fecha (sin CUIT ni nombre): confirmá") : "",
      proveedor: prov ? { cuit: prov.cuit, nombre: prov.nombre || proveedores.get(prov.cuit)?.nombre || "" } : null,
      destino: (() => { const r = reglaPara(m.concepto, reglas); return r?.tipo === "destino" ? r.destino : r?.destino || ""; })(),
      factura: factura ? { _id: String(factura._id), fecha: factura.fecha, tipo: factura.tipo, numero: `${String(factura.puntoVenta ?? 0).padStart(5, "0")}-${String(factura.numero ?? 0).padStart(8, "0")}`, total: factura.total } : null,
    };
  });

  // Por proveedor identificado: pagado en el año contra facturado en el año (notas de crédito restan).
  const porProveedor = new Map<string, { cuit: string; nombre: string; referencia: string; pagado: number; pagos: number; facturado: number; facturas: number }>();
  for (const f of filas) {
    if (!f.proveedor) continue;
    // Sin facturas cargadas no hay nombre: se usa la referencia que escribieron en la transferencia ("VAR yapur").
    const referencia = /\bVAR\s+(.+)$/i.exec(f.concepto)?.[1]?.trim() ?? "";
    const p = porProveedor.get(f.proveedor.cuit) ?? { cuit: f.proveedor.cuit, nombre: f.proveedor.nombre, referencia, pagado: 0, pagos: 0, facturado: 0, facturas: 0 };
    if (!p.referencia && referencia) p.referencia = referencia;
    p.pagado = round2(p.pagado + f.importe);
    p.pagos++;
    porProveedor.set(f.proveedor.cuit, p);
  }
  for (const c of compras) {
    const p = porProveedor.get(digitos(c.proveedorCuit));
    if (!p || c.fecha < inicio) continue;
    p.facturado = round2(p.facturado + (c.notaCredito ? -c.total : c.total));
    p.facturas++;
  }
  const listaProveedores = [...porProveedor.values()]
    .map((p) => ({ ...p, diferencia: round2(p.pagado - p.facturado), conocido: proveedores.has(p.cuit) }))
    .sort((a, b) => b.diferencia - a.diferencia);

  const total = (e: EstadoPago) => ({ cantidad: filas.filter((f) => f.estado === e).length, importe: round2(filas.filter((f) => f.estado === e).reduce((s, f) => s + f.importe, 0)) });
  const sinFacturaProv = listaProveedores.filter((p) => p.diferencia > Math.max(1, p.pagado * 0.01));
  return {
    anio,
    resumen: {
      pagos: filas.length,
      importe: round2(filas.reduce((s, f) => s + f.importe, 0)),
      conFactura: total("conFactura"),
      propuestas: total("propuesta"),
      aProveedor: total("proveedor"),
      sinFactura: total("sinFactura"),
      alertas: { cantidad: filas.filter((f) => f.alerta).length, importe: round2(filas.filter((f) => f.alerta).reduce((s, f) => s + f.importe, 0)) },
      umbrales,
      entreCuentasPropias: { cantidad: propios.length, importe: round2(-propios.reduce((s, m) => s + m.importe, 0)) },
      proveedoresConFaltante: sinFacturaProv.length,
      faltanteProveedores: round2(sinFacturaProv.reduce((s, p) => s + p.diferencia, 0)),
    },
    proveedores: listaProveedores,
    pagos: filas,
  };
};
