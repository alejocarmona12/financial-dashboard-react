// ======================================================================
// DATOS SUGERIDOS TOMADOS DE LA PLANILLA "Planilla_Ledesma_FINAL_FRY_DRAGON.xlsx"
// Se ofrecen como punto de partida en Configuración: el usuario ve la lista,
// confirma y recién ahí se guardan. Se pueden editar o desactivar después.
// Solo incluye lo que figura en la planilla; no se agregan datos supuestos
// (por ejemplo, no hay CUIT ni alícuotas de retención).
// ======================================================================

export const SUGERENCIAS = {
  clientes: [
    { nombre: "Argenti Lemon", observaciones: "Órdenes de compra ALSA-…" },
    { nombre: "El Duraznal", observaciones: "Órdenes de compra EDSA-…" },
  ],
  fincas: [
    { nombre: "Ucuchacra", cliente: "Argenti Lemon", observaciones: "En la planilla: Ucuchacra (Limon)" },
    { nombre: "Santa Ana I", cliente: "Argenti Lemon", observaciones: "" },
    { nombre: "El Cajón", cliente: "Argenti Lemon", observaciones: "En la planilla: El Cajon" },
    { nombre: "El Churqui", cliente: "Argenti Lemon", observaciones: "" },
    { nombre: "Las Lomadas", cliente: "El Duraznal", observaciones: "En la planilla: Las Lomadas (EDSA)" },
  ],
  labores: [
    { nombre: "Laterales", categoria: "General", precioUnitario: 398, alicuotaIva: 10.5, vigenteDesde: "2026-07-21", observaciones: "" },
    { nombre: "Techo", categoria: "General", precioUnitario: 485.5, alicuotaIva: 10.5, vigenteDesde: "2026-07-21", observaciones: "" },
    { nombre: "Laterales FD", categoria: "Fry Dragon", precioUnitario: 302, alicuotaIva: 10.5, vigenteDesde: "2026-08-18", observaciones: "En la planilla: Laterales - Fry Dragon" },
    { nombre: "Techo FD", categoria: "Fry Dragon", precioUnitario: 364, alicuotaIva: 10.5, vigenteDesde: "2026-09-03", observaciones: "En la planilla: Techo - Fry Dragon" },
  ],
  personas: [
    { nombre: "Ledesma Julio Ricardo", rol: "Maquinista", observaciones: "Podadora lateral: Ucuchacra, Santa Ana, Las Lomadas y El Churqui" },
    { nombre: "José Vera", rol: "Maquinista", observaciones: "Podadora techera (con Agustín Gonzales y Dante)" },
    { nombre: "Agustín Gonzales", rol: "Maquinista", observaciones: "Podadora techera (con José Vera y Dante)" },
    { nombre: "Dante", rol: "Maquinista", observaciones: "Podadora techera (con José Vera y Agustín Gonzales)" },
    { nombre: "Vizcarra Oti", rol: "Maquinista", observaciones: "Podadora techera: El Cajón" },
  ],
  // Máquinas informadas por el usuario (código de cada una).
  maquinas: [
    { nombre: "Lateral PHDL001", tipo: "Podadora lateral", patente: "PHDL001", responsable: "Ledesma Julio Ricardo", observaciones: "" },
    { nombre: "Techera PHT003", tipo: "Podadora techera", patente: "PHT003", responsable: "", observaciones: "" },
    { nombre: "Techera PHT005", tipo: "Podadora techera", patente: "PHT005", responsable: "", observaciones: "" },
    { nombre: "Techera PHT006", tipo: "Podadora techera", patente: "PHT006", responsable: "", observaciones: "" },
  ],
  cuentas: [
    { banco: "Banco Macro", numero: "10775/6", tipo: "Otra", observaciones: "Tipo de cuenta a confirmar" },
    { banco: "Banco Macro", numero: "3-140-0940082149-3", tipo: "Otra", observaciones: "Tipo de cuenta a confirmar" },
  ],
  retenciones: [
    { nombre: "Retención de IVA", impuesto: "IVA", jurisdiccion: "", regimen: "", observaciones: "" },
    { nombre: "Retención de Ingresos Brutos", impuesto: "IIBB", jurisdiccion: "", regimen: "", observaciones: "Completar jurisdicción" },
    { nombre: "Retención de Ganancias", impuesto: "Ganancias", jurisdiccion: "", regimen: "RG 830", observaciones: "" },
    { nombre: "Retención SUSS", impuesto: "SUSS", jurisdiccion: "", regimen: "", observaciones: "" },
  ],
} as const;
