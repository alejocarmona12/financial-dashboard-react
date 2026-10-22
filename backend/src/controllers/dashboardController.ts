import { exprCobroDeOrden, lookupPagosDeFactura, obtenerPlazoCobro, vencimientoCobro } from "../services/cobroService";
import { Response } from "express";
import { Types } from "mongoose";
import Combustible from "../Models/Combustible";
import Orden from "../Models/Orden";
import Transaction from "../Models/Transaction";
import Factura from "../Models/Factura";
import Cobro from "../Models/Cobro";
import Retencion from "../Models/Retencion";
import Presupuesto from "../Models/Presupuesto";
import { AuthRequest } from "../middleware/authMiddleware";

type AttentionPriority = "alta" | "media" | "baja";

// Período del tablero. Las fechas se guardan como medianoche UTC
// ("YYYY-MM-DD"), por eso los límites también se arman en UTC: así el
// resultado no depende de la zona horaria del servidor.
const getPeriod = (monthQuery: unknown, yearQuery: unknown) => {
  const now = new Date();
  const parsedYear = Number(yearQuery);
  const year = Number.isInteger(parsedYear) && parsedYear >= 2000 && parsedYear <= 2100 ? parsedYear : now.getFullYear();

  if (monthQuery === "all") return { year, month: "all" as const };

  if (monthQuery === "year") {
    return { year, month: "year" as const, start: new Date(Date.UTC(year, 0, 1)), end: new Date(Date.UTC(year + 1, 0, 1)) };
  }

  const parsedMonth = Number(monthQuery);
  const month = Number.isInteger(parsedMonth) && parsedMonth >= 0 && parsedMonth <= 11 ? parsedMonth : now.getMonth();

  return {
    year,
    month,
    start: new Date(Date.UTC(year, month, 1)),
    end: new Date(Date.UTC(year, month + 1, 1)),
  };
};

const withoutLinkedMovement = (sourceType: "orden" | "combustible") => [
  { $lookup: { from: "transactions", let: { sourceId: "$_id" }, pipeline: [{ $match: { sourceType, $expr: { $eq: ["$sourceId", "$$sourceId"] } } }], as: "financialMovement" } },
  { $match: { financialMovement: { $eq: [] } } },
];

const dateMatch = (field: string, period: { start?: Date; end?: Date }) =>
  period.start ? { [field]: { $gte: period.start, $lt: period.end } } : {};

const toDateString = (date: Date) => date.toISOString().slice(0, 10);

const formatAttention = (input: { tipo: string; titulo: string; detalle: string; prioridad: AttentionPriority; importe?: number; fecha?: Date; id: string; ruta: string }) => ({
  ...input,
  fecha: input.fecha ? input.fecha.toISOString() : undefined,
});

export const obtenerDetalleFinanciero = async (req: AuthRequest, res: Response) => {
  try {
    const userId = new Types.ObjectId(req.userId);
    const [transactions, ordenes, cargas] = await Promise.all([
      Transaction.find({ userId }).sort({ date: -1 }),
      Orden.find({ userId, estado: "Cobrada", fechaCobro: { $exists: true } }),
      Combustible.find({ userId }),
    ]);
    const linkedOrderIds = new Set(transactions.filter((item) => item.sourceType === "orden" && item.sourceId).map((item) => item.sourceId!.toString()));
    const linkedFuelIds = new Set(transactions.filter((item) => item.sourceType === "combustible" && item.sourceId).map((item) => item.sourceId!.toString()));
    const movements = [
      ...transactions.map((item) => ({ id: item._id.toString(), sourceType: item.sourceType ?? "manual", description: item.description ?? "", date: item.date, title: item.title, category: item.category, origin: item.sourceType === "cobro" ? "Cobro acreditado" : item.sourceType === "orden" ? "Orden cobrada" : item.sourceType === "combustible" ? "Combustible" : item.sourceType === "mantenimiento" ? "Mantenimiento" : "Movimiento manual", type: item.type, amount: item.amount, hasIVA: item.hasIVA, proveedor: item.proveedor ?? "", comprobante: item.comprobante ?? "", enlaceCorreo: item.enlaceCorreo ?? "", status: item.sourceType === "orden" || item.sourceType === "cobro" ? "Cobrada" : undefined })),
      ...ordenes.filter((item) => !linkedOrderIds.has(item._id.toString())).map((item) => ({ id: `orden-${item._id.toString()}`, sourceType: "orden", description: "", date: toDateString(item.fechaCobro!), title: `Cobro orden ${item.numero}`, category: "Órdenes cobradas", origin: "Orden cobrada", type: "income" as const, amount: item.total, hasIVA: false, status: "Cobrada" })),
      ...cargas.filter((item) => !linkedFuelIds.has(item._id.toString())).map((item) => ({ id: `combustible-${item._id.toString()}`, sourceType: "combustible", description: "", date: toDateString(item.fecha), title: `Combustible · ${item.equipo}`, category: "Combustible", origin: "Combustible", type: "expense" as const, amount: item.total, hasIVA: false })),
    ].sort((a, b) => b.date.localeCompare(a.date));
    res.json(movements);
  } catch (error) { console.error(error); res.status(500).json({ message: "Error al obtener el detalle financiero" }); }
};

const round2 = (value: number) => Math.round(value * 100) / 100;

export const obtenerResumenDashboard = async (req: AuthRequest, res: Response) => {
  try {
    const userId = new Types.ObjectId(req.userId);
    const period = getPeriod(req.query.month, req.query.year);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    await Presupuesto.updateMany({ userId, estado: "Enviado", vigencia: { $lt: today } }, { $set: { estado: "Vencido" } });
    const transactionPeriod = period.start ? { fechaTransaccion: { $gte: period.start, $lt: period.end } } : {};
    const yearStart = new Date(Date.UTC(period.year, 0, 1));
    const yearEnd = new Date(Date.UTC(period.year + 1, 0, 1));

    const [
      orderStates, fuel, fuelByType, transactionTotals, unlinkedOrderPayments, unlinkedFuel, invoices, legacyInvoiced,
      collectedPayments, legacyCollected, retentions, paymentCount, pendingOrders, invoicedOrders, receivableInvoices,
      pendingPayments, monthlyTransactions, recentTransactions, presupuestoStates, pendingBudgets, existing,
    ] = await Promise.all([
      Orden.aggregate<{ _id: string; cantidad: number; total: number }>([{ $match: { userId, estado: { $in: ["Pendiente", "Facturada", "Cobrada"] } } }, { $group: { _id: "$estado", cantidad: { $sum: 1 }, total: { $sum: "$total" } } }]),
      Combustible.aggregate<{ total: number; litros: number; cargas: number }>([{ $match: { userId, ...dateMatch("fecha", period) } }, { $group: { _id: null, total: { $sum: "$total" }, litros: { $sum: "$litros" }, cargas: { $sum: 1 } } }]),
      Combustible.aggregate<{ _id: string; total: number; litros: number }>([{ $match: { userId, ...dateMatch("fecha", period) } }, { $group: { _id: "$tipo", total: { $sum: "$total" }, litros: { $sum: "$litros" } } }, { $sort: { litros: -1 } }]),
      Transaction.aggregate<{ _id: "income" | "expense"; total: number }>([{ $match: { userId } }, { $set: { fechaTransaccion: { $convert: { input: "$date", to: "date", onError: null, onNull: null } } } }, { $match: transactionPeriod }, { $group: { _id: "$type", total: { $sum: "$amount" } } }]),
      Orden.aggregate<{ total: number }>([{ $match: { userId, estado: "Cobrada", ...dateMatch("fechaCobro", period) } }, ...withoutLinkedMovement("orden"), { $lookup: { from: "cobros", let: { ordenId: "$_id" }, pipeline: [{ $match: { $expr: { $and: [exprCobroDeOrden, { $eq: ["$estado", "Acreditado"] }] } } }], as: "workflowCobros" } }, { $match: { workflowCobros: { $eq: [] } } }, { $group: { _id: null, total: { $sum: "$total" } } }]),
      Combustible.aggregate<{ total: number }>([{ $match: { userId, ...dateMatch("fecha", period) } }, ...withoutLinkedMovement("combustible"), { $group: { _id: null, total: { $sum: "$total" } } }]),
      Factura.aggregate<{ total: number; iva: number }>([{ $match: { userId, estado: { $ne: "Cancelada" }, ...dateMatch("fecha", period) } }, { $group: { _id: null, total: { $sum: "$total" }, iva: { $sum: "$iva" } } }]),
      Orden.aggregate<{ total: number }>([{ $match: { userId, estado: { $in: ["Facturada", "Cobrada"] }, fechaFactura: { $exists: true }, ...dateMatch("fechaFactura", period) } }, { $lookup: { from: "facturas", let: { ordenId: "$_id" }, pipeline: [{ $match: { $expr: { $eq: ["$ordenId", "$$ordenId"] } } }], as: "workflowFacturas" } }, { $match: { workflowFacturas: { $eq: [] } } }, { $group: { _id: null, total: { $sum: "$total" } } }]),
      Cobro.aggregate<{ neto: number; bruto: number; cantidad: number }>([{ $match: { userId, estado: "Acreditado", ...dateMatch("fechaAcreditacion", period) } }, { $group: { _id: null, neto: { $sum: "$netoCobrado" }, bruto: { $sum: "$importeBruto" }, cantidad: { $sum: 1 } } }]),
      Orden.aggregate<{ total: number; cantidad: number }>([{ $match: { userId, estado: "Cobrada", ...dateMatch("fechaCobro", period) } }, { $lookup: { from: "cobros", let: { ordenId: "$_id" }, pipeline: [{ $match: { $expr: exprCobroDeOrden } }], as: "workflowCobros" } }, { $match: { workflowCobros: { $eq: [] } } }, { $group: { _id: null, total: { $sum: "$total" }, cantidad: { $sum: 1 } } }]),
      Retencion.aggregate<{ total: number }>([{ $match: { userId, ...dateMatch("fecha", period) } }, { $group: { _id: null, total: { $sum: "$importe" } } }]),
      Cobro.countDocuments({ userId, ...dateMatch("fecha", period) }),
      Orden.find({ userId, estado: "Pendiente" }).select("numero cliente fecha total").sort({ fecha: 1 }).limit(50),
      // OC facturadas por el circuito anterior (sin documentos Factura). Las que
      // tienen facturas se informan desde la factura, para no duplicar la alerta.
      Orden.aggregate<{ _id: Types.ObjectId; numero: string; cliente: string; fechaFactura?: Date; total: number }>([
        { $match: { userId, estado: "Facturada" } },
        { $lookup: { from: "facturas", let: { ordenId: "$_id" }, pipeline: [{ $match: { $expr: { $and: [{ $eq: ["$ordenId", "$$ordenId"] }, { $ne: ["$estado", "Cancelada"] }] } } }], as: "workflowFacturas" } },
        { $match: { workflowFacturas: { $eq: [] } } },
        { $sort: { fechaFactura: 1 } },
        { $limit: 50 },
        { $project: { numero: 1, cliente: 1, fechaFactura: 1, total: 1 } },
      ]),
      // Saldo de cada factura emitida: total menos el bruto aplicado por sus cobros
      // acreditados (una OP puede pagar varias facturas). Las retenciones no son deuda del cliente: forman parte
      // del bruto aplicado.
      Factura.aggregate<{ _id: Types.ObjectId; numero: string; cliente: string; fecha: Date; total: number; estado: string; ordenId?: Types.ObjectId; aplicado: number }>([
        { $match: { userId, estado: { $ne: "Cancelada" } } },
        lookupPagosDeFactura(),
        { $set: { aplicado: { $ifNull: [{ $first: "$pagos.bruto" }, 0] } } },
        { $match: { $expr: { $gt: [{ $subtract: ["$total", "$aplicado"] }, 0.009] } } },
        { $sort: { fecha: 1 } },
        { $project: { numero: 1, cliente: 1, fecha: 1, total: 1, estado: 1, ordenId: 1, aplicado: 1 } },
      ]),
      Cobro.find({ userId, estado: "Pendiente" }).select("numeroOrdenPago ordenId fecha importeBruto netoCobrado banco").sort({ fecha: 1 }).limit(50),
      Transaction.aggregate<{ month: number; type: "income" | "expense"; total: number }>([{ $match: { userId } }, { $set: { parsedDate: { $convert: { input: "$date", to: "date", onError: null, onNull: null } } } }, { $match: { parsedDate: { $ne: null, $gte: yearStart, $lt: yearEnd } } }, { $group: { _id: { month: { $month: "$parsedDate" }, type: "$type" }, total: { $sum: "$amount" } } }, { $project: { _id: 0, month: "$_id.month", type: "$_id.type", total: 1 } }]),
      Transaction.find({ userId }).sort({ date: -1, createdAt: -1 }).limit(8).select("title amount type category date sourceType createdAt"),
      Presupuesto.aggregate<{ _id: string; cantidad: number; total: number }>([{ $match: { userId } }, { $group: { _id: "$estado", cantidad: { $sum: 1 }, total: { $sum: "$total" } } }]),
      Presupuesto.find({ userId, estado: "Enviado" }).select("numero cliente vigencia total").sort({ vigencia: 1 }).limit(50),
      Promise.all([Transaction.exists({ userId }), Orden.exists({ userId }), Presupuesto.exists({ userId }), Combustible.exists({ userId }), Factura.exists({ userId })]),
    ]);

    const plazoCobro = await obtenerPlazoCobro(userId);
    const quantities = Object.fromEntries(orderStates.map(({ _id, cantidad }) => [_id, cantidad]));
    const orderTotals = Object.fromEntries(orderStates.map(({ _id, total }) => [_id, total]));
    const presupuestoQuantities = Object.fromEntries(presupuestoStates.map(({ _id, cantidad }) => [_id, cantidad]));
    const presupuestoTotals = Object.fromEntries(presupuestoStates.map(({ _id, total }) => [_id, total]));
    const totals = Object.fromEntries(transactionTotals.map(({ _id, total }) => [_id, total])) as Partial<Record<"income" | "expense", number>>;
    const ingresos = (totals.income ?? 0) + (unlinkedOrderPayments[0]?.total ?? 0);
    const gastos = (totals.expense ?? 0) + (unlinkedFuel[0]?.total ?? 0);
    const facturado = (invoices[0]?.total ?? 0) + (legacyInvoiced[0]?.total ?? 0);
    const cobrado = (collectedPayments[0]?.neto ?? 0) + (legacyCollected[0]?.total ?? 0);
    const cobrosAcreditados = (collectedPayments[0]?.cantidad ?? 0) + (legacyCollected[0]?.cantidad ?? 0);
    const ocAbiertas = (quantities.Pendiente ?? 0) + (quantities.Facturada ?? 0);

    // Pendiente de cobro a la fecha (no depende del período): saldo de las
    // facturas + OC facturadas por el circuito anterior.
    const saldoFacturas = receivableInvoices.reduce((sum, item) => sum + (item.total - item.aplicado), 0);
    const saldoOcAnteriores = invoicedOrders.reduce((sum, item) => sum + (item.total ?? 0), 0);
    const pendienteCobro = round2(saldoFacturas + saldoOcAnteriores);
    const documentosPendientes = receivableInvoices.length + invoicedOrders.length;

    // Una alerta nunca muestra "$ 0": si el documento no tiene importe cargado se dice explícitamente.
    const amountOrNote = (importe: number | undefined, detalle: string) =>
      importe && importe > 0 ? { importe, detalle } : { importe: undefined, detalle: detalle ? `${detalle} · Sin importe cargado` : "Sin importe cargado" };

    const attention = [
      ...receivableInvoices.map((item) => { const v = vencimientoCobro(item.fecha, plazoCobro); const titulo = v.diasAtraso > 0 ? `Factura ${item.numero} vencida hace ${v.diasAtraso} ${v.diasAtraso === 1 ? "día" : "días"}` : item.aplicado > 0 ? `Factura ${item.numero} cobrada parcialmente` : `Factura ${item.numero}: cobro esperado el ${v.cobroEsperado.toISOString().slice(8, 10)}/${v.cobroEsperado.toISOString().slice(5, 7)}`; return formatAttention({ tipo: "factura_pendiente", titulo, prioridad: v.diasAtraso > 0 || item.aplicado > 0 ? "alta" : "media", fecha: v.cobroEsperado, id: item._id.toString(), ruta: item.ordenId ? `/ordenes-compra?open=${item.ordenId}` : "/cobros?seccion=facturas", ...amountOrNote(round2(item.total - item.aplicado), item.cliente) }); }),
      ...invoicedOrders.map((item) => formatAttention({ tipo: "oc_facturada_sin_cobro", titulo: `OC ${item.numero} facturada sin cobro`, prioridad: "alta", fecha: item.fechaFactura ?? undefined, id: item._id.toString(), ruta: `/ordenes-compra?open=${item._id}`, ...amountOrNote(item.total, item.cliente) })),
      ...pendingPayments.map((item) => formatAttention({ tipo: "cobro_pendiente", titulo: `Cobro ${item.numeroOrdenPago} pendiente de acreditación`, prioridad: "alta", fecha: item.fecha, id: item._id.toString(), ruta: `/cobros?open=${item._id}`, ...amountOrNote(item.netoCobrado, item.banco || "Sin banco informado") })),
      ...pendingOrders.map((item) => formatAttention({ tipo: "oc_pendiente", titulo: `OC ${item.numero} sin facturar`, prioridad: "media", fecha: item.fecha, id: item._id.toString(), ruta: `/ordenes-compra?open=${item._id}`, ...amountOrNote(item.total, item.cliente) })),
      ...pendingBudgets.map((item) => formatAttention({ tipo: "presupuesto_enviado", titulo: `Presupuesto ${item.numero} esperando respuesta`, prioridad: "media", fecha: item.vigencia, id: item._id.toString(), ruta: `/presupuestos?open=${item._id}`, ...amountOrNote(item.total, item.cliente) })),
    ].sort((a, b) => ({ alta: 0, media: 1, baja: 2 }[a.prioridad] - { alta: 0, media: 1, baja: 2 }[b.prioridad]));

    const financialByMonth = Array.from({ length: 12 }, (_, index) => {
      const month = index + 1;
      const income = monthlyTransactions.find((item) => item.month === month && item.type === "income")?.total ?? 0;
      const expense = monthlyTransactions.find((item) => item.month === month && item.type === "expense")?.total ?? 0;
      return { month, income, expense, balance: income - expense };
    });
    const recentActivity = recentTransactions.map((item) => ({ id: item._id.toString(), title: item.title, type: item.type, amount: item.amount, category: item.category, date: item.date, source: item.sourceType }));

    const cycle = [
      { key: "presupuestos", label: "Presupuestos enviados", cantidad: presupuestoQuantities.Enviado ?? 0, importe: presupuestoTotals.Enviado ?? 0, ruta: "/presupuestos" },
      { key: "ordenes", label: "Órdenes sin facturar", cantidad: quantities.Pendiente ?? 0, importe: orderTotals.Pendiente ?? 0, ruta: "/ordenes-compra" },
      { key: "facturado", label: "Facturado sin cobrar", cantidad: documentosPendientes, importe: pendienteCobro, ruta: "/facturacion" },
      { key: "cobrado", label: period.month === "all" ? "Cobrado (historial)" : period.month === "year" ? "Cobrado en el año" : "Cobrado en el período", cantidad: cobrosAcreditados, importe: cobrado, ruta: "/ingresos" },
    ];

    const summary = { balance: ingresos - gastos, ingresos, gastos, gananciaPerdida: ingresos - gastos, facturado, cobrado, pendienteCobro, ocAbiertas, combustible: fuel[0]?.total ?? 0, litrosCombustible: fuel[0]?.litros ?? 0, presupuestosActivos: (presupuestoQuantities.Enviado ?? 0) + (presupuestoQuantities.Aceptado ?? 0), presupuestosAceptados: presupuestoQuantities.Aceptado ?? 0, presupuestosEnviados: presupuestoQuantities.Enviado ?? 0, presupuestosVencidos: presupuestoQuantities.Vencido ?? 0 };

    res.json({
      ...summary,
      facturasPendientes: quantities.Facturada ?? 0,
      ordenesPendientes: quantities.Pendiente ?? 0,
      ordenesCobradas: quantities.Cobrada ?? 0,
      combustibleMes: summary.combustible,
      litrosConsumidos: summary.litrosCombustible,
      cobradoMes: ingresos,
      gananciaOPerdida: summary.gananciaPerdida,
      oc: { totalOC: (quantities.Pendiente ?? 0) + (quantities.Facturada ?? 0) + (quantities.Cobrada ?? 0), totalFacturado: facturado, totalCobrado: cobrado, pendienteCobro, totalRetenciones: retentions[0]?.total ?? 0, iva105: invoices[0]?.iva ?? 0, ordenesPago: paymentCount, pendientes: quantities.Pendiente ?? 0, facturadas: quantities.Facturada ?? 0, cobradas: quantities.Cobrada ?? 0 },
      summary,
      period: { month: period.month, year: period.year },
      hasData: existing.some(Boolean),
      documentosPendientesCobro: documentosPendientes,
      cycle,
      fuel: { total: fuel[0]?.total ?? 0, litros: fuel[0]?.litros ?? 0, cargas: fuel[0]?.cargas ?? 0, porTipo: fuelByType.map((item) => ({ tipo: item._id, total: item.total, litros: item.litros })) },
      attention,
      charts: { financialByMonth },
      recentActivity,
    });
  } catch (error) { console.error(error); res.status(500).json({ message: "Error al obtener el dashboard" }); }
};
