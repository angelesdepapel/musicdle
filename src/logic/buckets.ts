/**
 * Rangos de las categorías numéricas.
 *
 * Los límites salen de los cuantiles del catálogo real (corrida del 2026-12-08, 3000 discos),
 * para que cada rango tenga una cantidad parecida de discos. Si el catálogo cambia mucho,
 * `npm run catalog` imprime los cuantiles nuevos.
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

export const TRACKS = spec([8, 10, 11, 13, 16], ["≤ 7", "8–9", "10", "11–12", "13–15", "16 +"]);

/** En segundos. */
export const DURATION = spec(
  [35 * 60, 40 * 60, 45 * 60, 50 * 60, 60 * 60],
  ["< 35 min", "35–40 min", "40–45 min", "45–50 min", "50–60 min", "60 min +"],
);

export const RATING = spec(
  [4.25, 4.4, 4.5, 4.6, 4.7],
  ["< 4,25", "4,25–4,4", "4,4–4,5", "4,5–4,6", "4,6–4,7", "4,7 +"],
);

/** Coleccionistas en Discogs (suma de todas las ediciones). */
export const COLLECTORS = spec(
  [1_500, 5_000, 12_000, 25_000, 55_000],
  ["< 1,5 mil", "1,5–5 mil", "5–12 mil", "12–25 mil", "25–55 mil", "55 mil +"],
);

/**
 * Reediciones = versiones del master en Discogs menos una. Discogs cuenta cada prensaje,
 * formato y país, así que los números son altos; los cortes salen de los cuartiles.
 */
export const REISSUES = spec([15, 40, 100], ["< 15", "15–39", "40–99", "100 +"]);

/** Índice del rango donde cae `value`. */
export function bucketOf(value: number, s: BucketSpec): number {
  let i = 0;
  while (i < s.bounds.length && value >= s.bounds[i]!) i++;
  return i;
}

export function bucketLabel(value: number, s: BucketSpec): string {
  return s.labels[bucketOf(value, s)]!;
}
