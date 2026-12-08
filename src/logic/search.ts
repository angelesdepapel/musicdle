/** Búsqueda para el autocompletado: sin tildes, sin mayúsculas, por palabras. */

export function normalize(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export interface Searchable {
  id: string;
  title: string;
  artist: string;
}

/**
 * Discos cuyo "artista título" contiene todas las palabras de la consulta.
 * Primero los que tienen una palabra que empieza con la consulta completa.
 */
export function search<T extends Searchable>(
  items: readonly T[],
  query: string,
  exclude: ReadonlySet<string> = new Set(),
  limit = 8,
): T[] {
  const q = normalize(query);
  if (q.length === 0) return [];
  const words = q.split(" ");
  const hits: { item: T; score: number }[] = [];
  for (const item of items) {
    if (exclude.has(item.id)) continue;
    const hay = normalize(`${item.artist} ${item.title}`);
    if (!words.every((w) => hay.includes(w))) continue;
    const startsWord = hay.startsWith(q) || hay.includes(` ${q}`);
    hits.push({ item, score: startsWord ? 0 : 1 });
  }
  hits.sort((a, b) => a.score - b.score);
  return hits.slice(0, limit).map((h) => h.item);
}
