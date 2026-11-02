export interface ConfiguracionImpuestos {
  ivaPeriodoInicio: string;
  ivaSaldoTecnicoInicial: number;
  ivaSaldoLibreInicial: number;
  iibbAlicuota?: number;
  observaciones: string;
}

export interface MesIva {
  periodo: string;
  fuenteDebito: "arca" | "facturas" | "sin datos";
  comprobantesVenta: number;
  ventasNetoGravado: number;
  debitoFiscal: number;
  comprobantesCompra: number;
  creditoFiscal: number;
  saldoTecnicoAnterior: number;
  impuestoDeterminado: number;
  saldoTecnicoSiguiente: number;
  retencionesIva: number;
  percepcionesIva: number;
  saldoLibreAnterior: number;
  aPagar: number;
  saldoLibreSiguiente: number;
  percepcionesSinClasificar: number;
  iibbBase: number;
  iibbImpuesto: number | null;
  retencionesIibb: number;
  /** Parte de las retenciones de IIBB que hizo el banco. */
  retencionesIibbBanco: number;
  percepcionesIibb: number;
  retencionesSuss: number;
  retencionesGanancias: number;
}

export interface PosicionIva {
  anio: number;
  periodoInicio: string;
  configuracion: ConfiguracionImpuestos;
  avisos: string[];
  meses: MesIva[];
  totales: {
    debitoFiscal: number;
    creditoFiscal: number;
    retencionesIva: number;
    percepcionesIva: number;
    aPagar: number;
    iibbBase: number;
    iibbImpuesto: number | null;
    retencionesIibb: number;
    /** Parte de las retenciones de IIBB que hizo el banco. */
    retencionesIibbBanco: number;
    percepcionesIibb: number;
    retencionesSuss: number;
    retencionesGanancias: number;
  };
}

// ── Ganancias ──────────────────────────────────────────────────────────────
export interface Tramo { desde: number; hasta?: number; fijo: number; porcentaje: number }
export interface Concepto { concepto: string; importe: number }

export interface DatosGanancias {
  anio: number;
  escala: Tramo[];
  gananciaNoImponible: number;
  deduccionEspecial: number;
  cargasFamilia: Concepto[];
  deduccionesGenerales: Concepto[];
  otrosGastos: Concepto[];
  anticipos: Concepto[];
  otrosPagosACuenta: Concepto[];
  /** Parte del impuesto al cheque que se toma como pago a cuenta (33% general, 100% MiPyME). */
  porcentajeImpuestoCheque?: number;
  observaciones: string;
}

export interface BienAmortizable {
  _id: string;
  descripcion: string;
  maquinaId?: string;
  compraId?: string;
  fechaAlta: string;
  fechaBaja: string | null;
  valorOrigen: number;
  vidaUtilAnios: number;
  observaciones?: string;
  cuota: number;
  acumulada: number;
  residual: number;
}

export interface SugerenciaBien {
  compraId: string;
  fecha: string;
  proveedor: string;
  comprobante: string;
  descripcion: string;
  maquinaId?: string;
  valorSugerido: number;
}

export interface ResultadoGanancias {
  anio: number;
  periodo: DatosGanancias | null;
  avisos: string[];
  ventas: { total: number; meses: Array<{ periodo: string; fuente: "arca" | "facturas"; importe: number }> };
  gastosCompras: { total: number; porDestino: Array<{ destino: string; cantidad: number; importe: number }> };
  amortizaciones: { total: number; bienes: BienAmortizable[] };
  sugerenciasBienes: SugerenciaBien[];
  otrosGastos: number;
  /** Impuesto al cheque del año, desde los resúmenes del banco. */
  impuestoCheque: { debitos: number; creditos: number; total: number; cantidad: number; porcentaje: number; pagoACuenta: number; gasto: number };
  gananciaNeta: number;
  deducciones: { gananciaNoImponible: number; deduccionEspecial: number; cargasFamilia: number; generales: number; total: number };
  baseImponible: number;
  impuesto: number | null;
  alicuotaEfectiva: number | null;
  pagosACuenta: { retenciones: number; cantidadRetenciones: number; anticipos: number; impuestoCheque: number; otros: number; total: number };
  saldo: number | null;
  baseAnticiposReferencia: number | null;
  proyeccion: null | { meses: number; ventasNetas: number; gastosCompras: number; gananciaNeta: number; baseImponible: number; impuesto: number | null };
}

export interface BienInput {
  descripcion: string;
  maquinaId: string;
  compraId: string;
  fechaAlta: string;
  fechaBaja: string;
  valorOrigen: number | "";
  vidaUtilAnios: number | "";
  observaciones: string;
}
