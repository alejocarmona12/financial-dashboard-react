// Formatos únicos para toda la aplicación (moneda, números y fechas en es-AR).

const moneyFormatters = new Map<number, Intl.NumberFormat>();

export const formatMoney = (value: number | null | undefined, decimals = 0): string => {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";

  let formatter = moneyFormatters.get(decimals);
  if (!formatter) {
    formatter = new Intl.NumberFormat("es-AR", {
      style: "currency",
      currency: "ARS",
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    moneyFormatters.set(decimals, formatter);
  }

  return formatter.format(value);
};

export const formatNumber = (value: number | null | undefined, decimals = 0): string =>
  value === null || value === undefined || Number.isNaN(value)
    ? "—"
    : value.toLocaleString("es-AR", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

export const formatPercent = (value: number | null | undefined, decimals = 1): string =>
  value === null || value === undefined || Number.isNaN(value)
    ? "—"
    : `${formatNumber(value, decimals)}%`;

// Las fechas "YYYY-MM-DD" se interpretan como fecha local para que no
// aparezcan corridas un día por la zona horaria.
export const parseDate = (value: string | Date | null | undefined): Date | null => {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;

  // "YYYY-MM-DD" o la medianoche UTC con que el servidor guarda las fechas
  // ("2026-10-01T00:00:00.000Z"): se toma solo el día, sin convertir a la hora
  // local (en Argentina, UTC-3, se mostraba el día anterior).
  const onlyDate = /^(\d{4})-(\d{2})-(\d{2})(?:T00:00:00(?:\.0+)?Z)?$/.exec(value);
  const date = onlyDate
    ? new Date(Number(onlyDate[1]), Number(onlyDate[2]) - 1, Number(onlyDate[3]))
    : new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
};

export const formatDate = (value: string | Date | null | undefined): string => {
  const date = parseDate(value);
  return date ? date.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—";
};

export const todayInputValue = (): string => {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
};

/** Litros con hasta 2 decimales, sin ceros de más: 120,5 L · 1.520 L. */
export const formatLiters = (value: number | null | undefined): string =>
  value === null || value === undefined || Number.isNaN(value)
    ? "—"
    : `${value.toLocaleString("es-AR", { minimumFractionDigits: 0, maximumFractionDigits: 2 })} L`;
