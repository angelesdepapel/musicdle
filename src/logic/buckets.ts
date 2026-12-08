/**
 * Rangos de las categorías numéricas.
 *
 * Los límites son PROVISORIOS: se ajustan mirando la distribución real del catálogo
 * (idealmente cuantiles, para que cada rango tenga una cantidad parecida de discos).
 *
 * Cada tabla es una lista de límites superiores exclusivos: con [10, 20], el rango 0 es
 * x < 10, el 1 es 10 ≤ x < 20 y el 2 es x ≥ 20.
 */

export interface BucketSpec {
  bounds: readonly number[];
  labels: readonly string[];
}

function spec(bounds: readonly number[], labels: readonly string[]): BucketSpec {
  if (labels.length !== bounds.length + 1) {
    throw new Error(`se esperaban ${bounds.length + 1} etiquetas, hay ${labels.length}`);
  }
  return { bounds, labels };
}

export const TRACKS = spec([7, 10, 13, 16, 21], ["≤ 6", "7–9", "10–12", "13–15", "16–20", "21 +"]);

/** En segundos. */
export const DURATION = spec(
  [30 * 60, 40 * 60, 50 * 60, 60 * 60, 75 * 60],
  ["< 30 min", "30–40 min", "40–50 min", "50–60 min", "60–75 min", "75 min +"],
);

export const RATING = spec(
  [3.5, 3.8, 4.0, 4.2, 4.4],
  ["< 3,5", "3,5–3,8", "3,8–4,0", "4,0–4,2", "4,2–4,4", "4,4 +"],
);

/** Cantidad de ratings en Discogs. */
export const RATING_COUNT = spec(
  [50, 150, 400, 1_000, 2_500],
  ["< 50", "50–150", "150–400", "400–1000", "1000–2500", "2500 +"],
);

/** Reediciones: ninguna, 1, pocas, muchas. */
export const REISSUES = spec([1, 2, 10], ["ninguna", "1", "pocas (2–9)", "muchas (10 +)"]);

/** Índice del rango donde cae `value`. */
export function bucketOf(value: number, s: BucketSpec): number {
  let i = 0;
  while (i < s.bounds.length && value >= s.bounds[i]!) i++;
  return i;
}

export function bucketLabel(value: number, s: BucketSpec): string {
  return s.labels[bucketOf(value, s)]!;
}
