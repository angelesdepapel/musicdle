/** Progreso del día en localStorage (comodidad: si falla, se juega igual sin guardar). */

export function load<T>(key: string, fallback: T, check: (v: unknown) => v is T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (check(parsed)) return parsed;
    }
  } catch {
    /* sin almacenamiento */
  }
  return fallback;
}

export function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* sin almacenamiento */
  }
}

export const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
export const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");
