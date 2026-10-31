import { Types } from "mongoose";
import Compra from "../Models/Compra";
import BienDeUso from "../Models/BienDeUso";
import { round2 } from "../utils/validation";
import { mes as mesDe, posicionIva, signo, ventasMensuales } from "./ivaService";
import { GASTO_COMPRA, calcularGanancias } from "./gananciasService";
import { calcularRentabilidad } from "./rentabilidadService";
import { estadoImportacionArca } from "./importacionArcaService";

// Resumen fiscal y operativo para el Centro de Control del dueño (año y, opcionalmente, mes).
// No calcula nada nuevo: junta lo que ya calculan IVA, Ganancias, Compras y Rentabilidad.

export interface AvisoTablero {
  id: string;
  titulo: string;
  detalle: string;
  ruta: string;
  prioridad: "alta" | "media";
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

export const resumenFiscal = async (userId: string, anio: number, mes?: number) => {
  const uid = new Types.ObjectId(userId);
  const desdeAnio = new Date(Date.UTC(anio, 0, 1));
  const hastaAnio = new Date(Date.UTC(anio + 1, 0, 1));
  const desde = mes ? new Date(Date.UTC(anio, mes - 1, 1)) : desdeAnio;
  const hasta = mes ? new Date(Date.UTC(anio, mes, 1)) : hastaAnio;
  const periodoMes = mes ? `${anio}-${String(mes).padStart(2, "0")}` : null;

  const [ventas, comprasMes, sinClasificar, iva, ganancias, rentabilidad, bienes] = await Promise.all([
    ventasMensuales(uid, hastaAnio, desdeAnio),
    Compra.aggregate<{ _id: string; cantidad: number; gasto: number; credito: number }>([
      { $match: { userId: uid, fecha: { $gte: desdeAnio, $lt: hastaAnio } } },
      { $group: { _id: mesDe, cantidad: { $sum: 1 }, gasto: { $sum: GASTO_COMPRA }, credito: { $sum: { $cond: [{ $in: ["$letra", ["A", "M"]] }, signo("totalIva"), 0] } } } },
    ]),
    Compra.countDocuments({ userId: uid, fecha: { $gte: desdeAnio, $lt: hastaAnio }, $expr: { $gt: [{ $subtract: [{ $subtract: ["$otrosTributos", { $ifNull: ["$percepcionIva", 0] }] }, { $ifNull: ["$percepcionIibb", 0] }] }, 0.009] } }),
    posicionIva(userId, anio),
    calcularGanancias(userId, anio),
    calcularRentabilidad(userId, desde, hasta),
    BienDeUso.countDocuments({ userId: uid }),
  ]);
  const importacion = await estadoImportacionArca(userId);

  const compras = new Map(comprasMes.map((c) => [c._id, c]));
  const mensual = Array.from({ length: 12 }, (_, i) => {
    const p = `${anio}-${String(i + 1).padStart(2, "0")}`;
    const v = ventas.get(p);
    const c = compras.get(p);
    return { mes: i + 1, ventas: round2((v?.neto ?? 0) + (v?.noGravadoExento ?? 0)), compras: round2(c?.gasto ?? 0), provisorio: v?.fuente === "facturas" };
  });
  const enPeriodo = (m: { mes: number }) => !mes || m.mes === mes;
  const ventasPeriodo = round2(mensual.filter(enPeriodo).reduce((s, m) => s + m.ventas, 0));
  const comprasPeriodo = round2(mensual.filter(enPeriodo).reduce((s, m) => s + m.compras, 0));
  const cantidadVentas = [...ventas.entries()].filter(([p]) => !periodoMes || p === periodoMes).reduce((s, [, v]) => s + v.cantidad, 0);
  const cantidadCompras = comprasMes.filter((c) => !periodoMes || c._id === periodoMes).reduce((s, c) => s + c.cantidad, 0);

  // IVA del período: un mes → su resultado; el año → la suma a pagar y el saldo a favor al cierre.
  const mesesIva = iva.meses.filter((m) => !periodoMes || m.periodo === periodoMes);
  const ultimoMes = [...mesesIva].reverse().find((m) => m.fuenteDebito !== "sin datos" || m.comprobantesCompra > 0) ?? mesesIva[mesesIva.length - 1];
  const ivaPeriodo = {
    etiqueta: mes ? `${MESES[mes - 1]} ${anio}` : `año ${anio}`,
    aPagar: round2(mesesIva.reduce((s, m) => s + m.aPagar, 0)),
    aFavorAlCierre: ultimoMes ? round2(ultimoMes.saldoTecnicoSiguiente + ultimoMes.saldoLibreSiguiente) : 0,
    provisorio: mesesIva.some((m) => m.fuenteDebito === "facturas"),
  };

  const maquinas = rentabilidad.maquinas.filter((m) => m.maquinaId && (m.ingresos || m.costosDirectos));
  const ordenadas = [...maquinas].sort((a, b) => b.margenOperativo - a.margenOperativo);
  const rentabilidadResumen = {
    ingresos: rentabilidad.totales.ingresos,
    margen: rentabilidad.totales.margenOperativo,
    margenPorcentaje: rentabilidad.totales.margenPorcentaje,
    mejor: ordenadas[0] ? { nombre: ordenadas[0].nombre, margen: ordenadas[0].margenOperativo } : null,
    peor: ordenadas.length > 1 ? { nombre: ordenadas[ordenadas.length - 1].nombre, margen: ordenadas[ordenadas.length - 1].margenOperativo } : null,
  };

  // Pendientes de impuestos (se suman a "Requiere atención").
  const avisos: AvisoTablero[] = [];
  if (importacion.vencida)
    avisos.push({
      id: "importar-arca",
      titulo: importacion.diasDesdeImportacion === null ? "Todavía no se importó nada de ARCA" : `Hace ${importacion.diasDesdeImportacion} días que no se importa de ARCA`,
      detalle: "Bajá «Mis Comprobantes» Recibidos y Emitidos del año e importalos: lo que ya está no se repite.",
      ruta: "/compras?importar=1",
      prioridad: "alta",
    });
  if (sinClasificar) avisos.push({ id: "percepciones", titulo: `${sinClasificar} ${sinClasificar === 1 ? "compra con percepciones" : "compras con percepciones"} sin clasificar`, detalle: `Hay que indicar si son de IVA o de IIBB (${anio}); mientras tanto no se descuentan.`, ruta: "/compras", prioridad: "media" });
  const provisorios = iva.meses.filter((m) => m.fuenteDebito === "facturas").length;
  if (provisorios) avisos.push({ id: "provisorios", titulo: `Faltan ventas de ARCA en ${provisorios} ${provisorios === 1 ? "mes" : "meses"} de ${anio}`, detalle: "El IVA de esos meses se calcula con las facturas del sistema. Importá «Mis Comprobantes Emitidos».", ruta: "/compras?importar=1", prioridad: "media" });
  if (!iva.configuracion.ivaPeriodoInicio) avisos.push({ id: "saldos-iva", titulo: "Faltan los saldos iniciales de IVA", detalle: "Los carga el contador con la última declaración presentada.", ruta: "/impuestos", prioridad: "media" });
  if (!ganancias.periodo || !ganancias.periodo.escala?.length) avisos.push({ id: "ganancias", titulo: `Faltan los datos de Ganancias ${anio}`, detalle: "Escala del art. 94 y deducciones: los carga el contador.", ruta: "/impuestos?ver=ganancias", prioridad: "media" });
  if (!bienes) avisos.push({ id: "bienes", titulo: "Las máquinas no están cargadas como bienes de uso", detalle: "Sin eso no se descuenta la amortización en Ganancias ni en la rentabilidad.", ruta: "/impuestos?ver=ganancias", prioridad: "media" });
  if (ivaPeriodo.aPagar > 0 && mes) avisos.push({ id: "iva-mes", titulo: `IVA estimado a pagar de ${ivaPeriodo.etiqueta}`, detalle: "Revisalo con el contador antes del vencimiento.", ruta: "/impuestos", prioridad: "alta" });

  return {
    anio,
    mes: mes ?? null,
    hayDatos: ventasPeriodo !== 0 || comprasPeriodo !== 0 || mensual.some((m) => m.ventas || m.compras),
    ventas: { neto: ventasPeriodo, cantidad: cantidadVentas },
    compras: { gasto: comprasPeriodo, cantidad: cantidadCompras },
    resultadoFacturado: round2(ventasPeriodo - comprasPeriodo),
    iva: ivaPeriodo,
    ganancias: {
      faltanDatos: ganancias.impuesto === null,
      gananciaNeta: ganancias.gananciaNeta,
      impuesto: ganancias.impuesto,
      saldo: ganancias.saldo,
    },
    rentabilidad: rentabilidadResumen,
    mensual,
    avisos,
  };
};
