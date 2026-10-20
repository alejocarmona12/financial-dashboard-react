// Copia solo los campos permitidos del body. Evita que un cliente pueda
// sobrescribir datos sensibles como userId, sourceType o identificadores.
export const pick = <K extends string>(
  source: unknown,
  keys: readonly K[]
): Partial<Record<K, unknown>> => {
  const result: Partial<Record<K, unknown>> = {};

  if (!source || typeof source !== "object") return result;

  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(source, key)) {
      result[key] = (source as Record<string, unknown>)[key];
    }
  }

  return result;
};
