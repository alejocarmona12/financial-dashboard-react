import { Types } from "mongoose";
import Compra from "../Models/Compra";
import ComprobanteEmitido from "../Models/ComprobanteEmitido";
import Factura from "../Models/Factura";
import Retencion from "../Models/Retencion";
import { Empresa } from "../Models/catalogos";
import { crearXlsx, type Columna, type Hoja, type ValorCelda } from "../utils/xlsxEscritor";
import { posicionIva, ventasMensuales } from "./ivaService";
import { calcularGanancias } from "./gananciasService";

// Libro para el contador (Excel): resumen de IVA, libros IVA ventas y compras, retenciones y Ganancias.
// Los importes de notas de crédito van en negativo para que las sumas den el neto.

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const comprobante = (pv: number, n: number) => `${String(pv).padStart(5, "0")}-${String(n).padStart(8, "0")}`;
const m = (titulo: string, ancho = 15): Columna => ({ titulo, formato: "moneda", sumar: true, ancho });

interface Alic { neto105?: number; iva105?: number; neto21?: number; iva21?: number; neto27?: number; iva27?: number; neto0?: number; neto25?: number; iva25?: number; neto5?: number; iva5?: number }
const otrasAlicuotas = (a: Alic = {}) => ({ neto: (a.neto0 ?? 0) + (a.neto25 ?? 0) + (a.neto5 ?? 0), iva: (a.iva25 ?? 0) + (a.iva5 ?? 0) });

export const libroContador = async (userId: string, anio: number, mes?: number) => {
  const uid = new Types.ObjectId(userId);
  const desde = new Date(Date.UTC(anio, mes ? mes - 1 : 0, 1));
  const hasta = mes ? new Date(Date.UTC(anio, mes, 1)) : new Date(Date.UTC(anio + 1, 0, 1));
  const periodo = mes ? `${MESES[mes - 1]} ${anio}` : `Año ${anio}`;

  const [empresa, emitidos, ventasMes, compras, retenciones, iva, ganancias] = await Promise.all([
    Empresa.findOne({ userId: uid }).lean<{ razonSocial?: string; cuit?: string }>(),
    ComprobanteEmitido.find({ userId: uid, fecha: { $gte: desde, $lt: hasta } }).sort({ fecha: 1, puntoVenta: 1, numero: 1 }).lean(),
    ventasMensuales(uid, hasta, desde),
    Compra.find({ userId: uid, fecha: { $gte: desde, $lt: hasta } }).sort({ fecha: 1, proveedorNombre: 1 }).lean(),
    Retencion.find({ userId: uid, fecha: { $gte: desde, $lt: hasta } }).sort({ fecha: 1 }).populate("cobroId", "numeroOrdenPago cliente").populate("facturaId", "numero").lean(),
    posicionIva(userId, anio),
    mes ? Promise.resolve(null) : calcularGanancias(userId, anio),
  ]);
  const encabezado = [empresa?.razonSocial || "Ledesma · Poda y Servicios", empresa?.cuit ? `CUIT ${empresa.cuit}` : ""].filter(Boolean).join(" · ");
  const subtitulo = `${encabezado} · ${periodo} · Generado el ${new Date().toLocaleDateString("es-AR")}`;
  const hojas: Hoja[] = [];

  // ── Resumen IVA (siempre el año completo, para ver el arrastre de saldos) ──
  hojas.push({
    nombre: "Resumen IVA",
    titulo: `Posición de IVA ${anio}`,
    subtitulo: `${encabezado} · Estimación del sistema; la declaración la presenta el contador.`,
    columnas: [
      { titulo: "Mes", ancho: 12 }, { titulo: "Fuente del débito", ancho: 20 }, m("Débito fiscal"), m("Crédito fiscal"),
      { titulo: "Saldo técnico anterior", formato: "moneda", ancho: 15 }, m("Impuesto determinado"), m("Retenciones IVA"), m("Percepciones IVA"),
      { titulo: "Libre disponibilidad anterior", formato: "moneda", ancho: 15 }, m("Saldo a pagar"),
      { titulo: "Saldo técnico a favor (sigue)", formato: "moneda", ancho: 15 }, { titulo: "Libre disponibilidad (sigue)", formato: "moneda", ancho: 15 },
      m("Base IIBB (ventas netas)"), m("Retenciones IIBB"), m("Percepciones IIBB"), m("Retenciones SUSS"), m("Retenciones Ganancias"),
    ],
    filas: iva.meses.map((x) => [
      MESES[Number(x.periodo.slice(5, 7)) - 1],
      x.fuenteDebito === "arca" ? "ARCA (emitidos)" : x.fuenteDebito === "facturas" ? "Facturas del sistema (provisorio)" : "Sin ventas",
      x.debitoFiscal, x.creditoFiscal, x.saldoTecnicoAnterior, x.impuestoDeterminado, x.retencionesIva, x.percepcionesIva, x.saldoLibreAnterior, x.aPagar,
      x.saldoTecnicoSiguiente, x.saldoLibreSiguiente, x.iibbBase, x.retencionesIibb, x.percepcionesIibb, x.retencionesSuss, x.retencionesGanancias,
    ]),
    totales: true,
    notas: iva.avisos,
  });

  // ── Libro IVA Ventas ──
  const filasVentas: ValorCelda[][] = emitidos.map((c) => {
    const s = c.notaCredito ? -1 : 1;
    const a = (c.alicuotas ?? {}) as Alic;
    const o = otrasAlicuotas(a);
    return [new Date(c.fecha), c.tipo, comprobante(c.puntoVenta, c.numero), c.clienteCuit, c.clienteNombre,
      s * (a.neto21 ?? 0), s * (a.iva21 ?? 0), s * (a.neto105 ?? 0), s * (a.iva105 ?? 0), s * (a.neto27 ?? 0), s * (a.iva27 ?? 0), s * o.neto, s * o.iva,
      s * c.noGravado, s * c.exento, s * (c.otrosConceptos ?? 0), s * c.otrosTributos, s * c.totalIva, s * c.total, c.cae, "ARCA"];
  });
  // Meses sin comprobantes de ARCA: facturas del sistema (provisorio, sin detalle por alícuota).
  const mesesSistema = [...ventasMes.entries()].filter(([, v]) => v.fuente === "facturas").map(([p]) => p);
  if (mesesSistema.length) {
    const facturas = await Factura.find({ userId: uid, fecha: { $gte: desde, $lt: hasta }, estado: { $ne: "Cancelada" } }).sort({ fecha: 1 }).lean();
    for (const f of facturas) {
      if (!mesesSistema.includes(new Date(f.fecha).toISOString().slice(0, 7))) continue;
      filasVentas.push([new Date(f.fecha), "Factura (sistema)", f.numero, "", f.cliente, null, null, null, null, null, null, f.neto, f.iva, null, null, null, null, f.iva, f.total, "", "Sistema (provisorio)"]);
    }
    filasVentas.sort((x, y) => (x[0] as Date).getTime() - (y[0] as Date).getTime());
  }
  hojas.push({
    nombre: "IVA Ventas",
    titulo: `Libro IVA Ventas · ${periodo}`,
    subtitulo,
    columnas: [
      { titulo: "Fecha", formato: "fecha" }, { titulo: "Tipo", ancho: 20 }, { titulo: "Número", ancho: 16 }, { titulo: "CUIT", ancho: 15 }, { titulo: "Cliente", ancho: 32 },
      m("Neto 21%"), m("IVA 21%"), m("Neto 10,5%"), m("IVA 10,5%"), m("Neto 27%"), m("IVA 27%"), m("Neto otras alícuotas"), m("IVA otras alícuotas"),
      m("No gravado"), m("Exento"), m("Otros conceptos (no detallados por ARCA)"), m("Otros tributos"), m("IVA total"), m("Total"), { titulo: "CAE", ancho: 16 }, { titulo: "Origen", ancho: 18 },
    ],
    filas: filasVentas,
    totales: true,
    notas: [
      "Las notas de crédito van en negativo.",
      ...(mesesSistema.length ? ["Las filas con origen «Sistema (provisorio)» son de meses sin los comprobantes emitidos de ARCA: falta importarlos para tener el detalle por alícuota."] : []),
    ],
  });

  // ── Libro IVA Compras ──
  hojas.push({
    nombre: "IVA Compras",
    titulo: `Libro IVA Compras · ${periodo}`,
    subtitulo,
    columnas: [
      { titulo: "Fecha", formato: "fecha" }, { titulo: "Tipo", ancho: 20 }, { titulo: "Número", ancho: 16 }, { titulo: "CUIT", ancho: 15 }, { titulo: "Proveedor", ancho: 32 },
      m("Neto 21%"), m("IVA 21%"), m("Neto 10,5%"), m("IVA 10,5%"), m("Neto 27%"), m("IVA 27%"), m("Neto otras alícuotas"), m("IVA otras alícuotas"),
      m("No gravado"), m("Exento"), m("Otros conceptos (no detallados por ARCA)"), m("Percepción IVA"), m("Percepción IIBB"), m("Otros tributos sin clasificar"), m("Total"), m("Crédito fiscal computable"),
      { titulo: "Destino", ancho: 22 }, { titulo: "Descripción", ancho: 30 }, { titulo: "CAE", ancho: 16 }, { titulo: "Origen", ancho: 10 },
    ],
    filas: compras.map((c) => {
      const s = c.notaCredito ? -1 : 1;
      const a = (c.alicuotas ?? {}) as Alic;
      const o = otrasAlicuotas(a);
      const sinClasificar = Math.round(((c.otrosTributos ?? 0) - (c.percepcionIva ?? 0) - (c.percepcionIibb ?? 0)) * 100) / 100;
      const computable = c.letra === "A" || c.letra === "M" ? c.totalIva : 0;
      return [new Date(c.fecha), c.tipo, c.sinNumero ? "s/n" : comprobante(c.puntoVenta, c.numero), c.proveedorCuit, c.proveedorNombre,
        s * (a.neto21 ?? 0), s * (a.iva21 ?? 0), s * (a.neto105 ?? 0), s * (a.iva105 ?? 0), s * (a.neto27 ?? 0), s * (a.iva27 ?? 0), s * o.neto, s * o.iva,
        s * c.noGravado, s * c.exento, s * (c.otrosConceptos ?? 0), s * (c.percepcionIva ?? 0), s * (c.percepcionIibb ?? 0), s * sinClasificar, s * c.total, s * computable,
        c.destino, c.descripcion, c.cae, c.origen === "arca" ? "ARCA" : "Manual"];
    }),
    totales: true,
    notas: [
      "Las notas de crédito van en negativo.",
      "Las facturas B y C no dan crédito fiscal: su IVA no se computa.",
      "«Otros conceptos»: parte del total que ARCA no detalla (en tiques de combustible, los impuestos al combustible). No da crédito fiscal.",
    ],
  });

  // ── Retenciones sufridas ──
  hojas.push({
    nombre: "Retenciones",
    titulo: `Retenciones sufridas · ${periodo}`,
    subtitulo,
    columnas: [
      { titulo: "Fecha", formato: "fecha" }, { titulo: "Impuesto", ancho: 12 }, { titulo: "Certificado", ancho: 18 }, { titulo: "Cliente (agente)", ancho: 30 },
      { titulo: "Orden de pago", ancho: 16 }, { titulo: "Factura", ancho: 16 }, m("Base imponible"), m("Importe retenido"),
    ],
    filas: retenciones.map((r) => {
      const cobro = r.cobroId as unknown as { numeroOrdenPago?: string; cliente?: string } | null;
      const factura = r.facturaId as unknown as { numero?: string } | null;
      return [new Date(r.fecha), r.tipo, r.certificado, cobro?.cliente ?? "", cobro?.numeroOrdenPago ?? "", factura?.numero ?? "", r.baseImponible ?? null, r.importe];
    }),
    totales: true,
    notas: ["Son pagos a cuenta del impuesto correspondiente, no gastos."],
  });

  // ── Ganancias (solo año completo) ──
  if (ganancias) {
    const g = ganancias;
    const filas: ValorCelda[][] = [
      ["Ventas netas (sin IVA)", g.ventas.total],
      ["− Gastos de compras (sin IVA computable)", g.gastosCompras.total],
      ...g.gastosCompras.porDestino.map((d) => [`      ${d.destino} (${d.cantidad} comprobantes)`, d.importe] as ValorCelda[]),
      ["− Amortización de bienes de uso", g.amortizaciones.total],
      ["− Otros gastos deducibles (cargados por el contador)", g.otrosGastos],
      ["Ganancia neta", g.gananciaNeta],
      ["− Ganancia no imponible", g.deducciones.gananciaNoImponible],
      ["− Deducción especial", g.deducciones.deduccionEspecial],
      ["− Cargas de familia", g.deducciones.cargasFamilia],
      ["− Deducciones generales", g.deducciones.generales],
      ["Ganancia sujeta a impuesto", g.baseImponible],
      ["Impuesto según escala del art. 94", g.impuesto ?? "Falta la escala"],
      ["− Retenciones de Ganancias", g.pagosACuenta.retenciones],
      ["− Anticipos pagados", g.pagosACuenta.anticipos],
      ["− Otros pagos a cuenta", g.pagosACuenta.otros],
      [g.saldo !== null && g.saldo < 0 ? "Saldo a favor" : "Saldo a pagar", g.saldo === null ? "—" : Math.abs(g.saldo)],
    ];
    hojas.push({
      nombre: "Ganancias",
      titulo: `Estimación de Ganancias ${anio}`,
      subtitulo: `${encabezado} · Estimación del sistema con los datos cargados; la declaración la presenta el contador.`,
      columnas: [{ titulo: "Concepto", ancho: 55 }, { titulo: "Importe", formato: "moneda", ancho: 18 }],
      filas,
      notas: g.avisos,
    });
    hojas.push({
      nombre: "Bienes de uso",
      titulo: `Bienes de uso y amortizaciones ${anio}`,
      subtitulo: encabezado,
      columnas: [{ titulo: "Bien", ancho: 34 }, { titulo: "Fecha de alta", formato: "fecha", ancho: 13 }, { titulo: "Fecha de baja", formato: "fecha", ancho: 13 }, m("Valor de origen"), { titulo: "Vida útil (años)", formato: "numero", ancho: 10 }, m(`Cuota ${anio}`), m("Amortización acumulada"), m("Valor residual")],
      filas: g.amortizaciones.bienes.map((b) => [b.descripcion, new Date(b.fechaAlta), b.fechaBaja ? new Date(b.fechaBaja) : null, b.valorOrigen, b.vidaUtilAnios, b.cuota, b.acumulada, b.residual]),
      totales: true,
      notas: ["Amortización lineal: el año de alta se amortiza completo y el año de baja no."],
    });
  }

  const nombreArchivo = `Ledesma_contador_${anio}${mes ? `-${String(mes).padStart(2, "0")}` : ""}.xlsx`;
  return { archivo: crearXlsx(hojas), nombreArchivo };
};
