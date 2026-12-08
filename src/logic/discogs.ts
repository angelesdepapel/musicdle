/** Tipos y lógica pura de Discogs para el modo aleatorio (los datos se traen sin clave). */

export interface DgMaster {
  id: number;
  title: string;
  year?: number;
  main_release: number;
  genres?: string[];
  styles?: string[];
}

export interface DgRelease {
  community?: { have?: number; want?: number; rating?: { average: number; count: number } };
}

/** Lo que aporta Discogs a un disco: géneros, reediciones, nota y votos. */
export interface DiscogsParts {
  master: DgMaster;
  release: DgRelease | null;
  /** Cantidad de versiones del master; null si no se pudo traer. */
  versions: number | null;
}

/** Id del master de Discogs a partir de las relaciones URL de un release group de MusicBrainz. */
export function discogsMasterId(relations: readonly { url?: { resource?: string } }[] | undefined): number | null {
  for (const r of relations ?? []) {
    const m = /discogs\.com\/master\/(\d+)/.exec(r.url?.resource ?? "");
    if (m) return Number(m[1]);
  }
  return null;
}

// ---------- pool del modo aleatorio ----------

export interface PoolItem {
  /** Id del master de Discogs. */
  id: number;
  /** "Artista - Título", tal como lo da Discogs (solo para depurar). */
  title: string;
}

export interface PoolEntry {
  style: string;
  items: PoolItem[];
}

/** Los N discos más populares de cada género, precalculado por scripts/build-pool.ts. */
export interface Pool {
  generatedAt: string;
  perStyle: number;
  entries: PoolEntry[];
}

/**
 * Elige un género al azar y uno de sus discos al azar, saltando los ya probados.
 * null si no queda ninguno sin probar.
 */
export function pickFromPool(
  pool: Pool,
  rand: () => number,
  tried: ReadonlySet<number> = new Set(),
): { style: string; item: PoolItem } | null {
  const entries = pool.entries
    .map((e) => ({ style: e.style, items: e.items.filter((i) => !tried.has(i.id)) }))
    .filter((e) => e.items.length > 0);
  if (entries.length === 0) return null;
  const entry = entries[Math.floor(rand() * entries.length)]!;
  return { style: entry.style, item: entry.items[Math.floor(rand() * entry.items.length)]! };
}
