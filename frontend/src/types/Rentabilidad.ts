export interface RentabilidadMaquina {
  maquinaId: string | null;
  nombre: string;
  codigo: string;
  tipo: string;
  trabajos: number;
  plantas: number;
  ingresos: number;
  costoPersonal: number;
  trabajosSinTarifa: number;
  combustible: number;
  combustibleEstimado: number;
  litros: number;
  mantenimiento: number;
  mantenimientos: number;
  costosDirectos: number;
  margenOperativo: number;
  margenPorcentaje: number | null;
  amortizacion: number;
  margenFinal: number;
  ingresoPorPlanta: number | null;
  costoPorPlanta: number | null;
}

export interface RentabilidadFinca {
  finca: string;
  cliente: string;
  trabajos: number;
  plantas: number;
  ingresos: number;
  costoPersonal: number;
  sinTarifa: number;
  margenDirecto: number;
  ingresoPorPlanta: number | null;
}

export interface Rentabilidad {
  desde: string;
  hasta: string;
  avisos: string[];
  maquinas: RentabilidadMaquina[];
  fincas: RentabilidadFinca[];
  mensual: Array<{ periodo: string; ingresos: number; costos: number; margen: number }>;
  combustibleSinAsignar: number;
  litrosSinAsignar: number;
  totales: {
    ingresos: number;
    costosDirectos: number;
    costoPersonal: number;
    combustible: number;
    mantenimiento: number;
    margenOperativo: number;
    margenPorcentaje: number | null;
    amortizacion: number;
    plantas: number;
  };
}
