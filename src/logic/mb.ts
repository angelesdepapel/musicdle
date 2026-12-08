/** Lógica pura para normalizar datos de MusicBrainz y duraciones de Discogs (script del catálogo). */
import { normalize } from "./search.ts";

export interface MbRelease {
  id: string;
  date?: string;
  status?: string;
  country?: string;
  "text-representation"?: { language?: string | null };
  media?: { "track-count"?: number; format?: string | null }[];
}

function trackCount(r: MbRelease): number {
  return (r.media ?? []).reduce((n, m) => n + (m["track-count"] ?? 0), 0);
}

/**
 * Elige la "edición original":
 * 1. Ediciones oficiales con fecha, solo las del primer año (las reediciones con bonus son más
 *    numerosas que las originales y si no ganarían).
 * 2. Entre ellas, la cantidad de canciones más común (deja fuera la japonesa con bonus que salió
 *    antes) y, dentro de esa, la más antigua.
 */
export function pickOriginalRelease(releases: readonly MbRelease[]): MbRelease | null {
  const dated = releases.filter((r) => r.status === "Official" && r.date && trackCount(r) > 0);
  const firstYear = dated.map((r) => r.date!.slice(0, 4)).sort()[0];
  const pool = dated.filter((r) => r.date!.slice(0, 4) === firstYear);
  const candidates = pool.length > 0 ? pool : releases.filter((r) => trackCount(r) > 0);
  if (candidates.length === 0) return null;

  const freq = new Map<number, number>();
  for (const r of candidates) freq.set(trackCount(r), (freq.get(trackCount(r)) ?? 0) + 1);
  // Moda; ante empate, la que tenga la edición más antigua.
  const earliest = (n: number) =>
    candidates
      .filter((r) => trackCount(r) === n)
      .map((r) => r.date ?? "9999")
      .sort()[0]!;
  const mode = [...freq.entries()].sort((a, b) => b[1] - a[1] || earliest(a[0]).localeCompare(earliest(b[0])))[0]![0];

  return candidates
    .filter((r) => trackCount(r) === mode)
    .sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999"))[0]!;
}

/**
 * Idioma más común entre las ediciones (ISO 639-3 → BCP 47).
 * "zxx" (sin contenido lingüístico) = instrumental → null. "mul" se mantiene (varios idiomas).
 */
export function pickLanguage(releases: readonly MbRelease[]): string | null {
  const freq = new Map<string, number>();
  for (const r of releases) {
    const l = r["text-representation"]?.language;
    if (l) freq.set(l, (freq.get(l) ?? 0) + 1);
  }
  const top = [...freq.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!top || top === "zxx") return null;
  if (top === "mul") return "mul";
  try {
    return Intl.getCanonicalLocales(top)[0] ?? top;
  } catch {
    return top;
  }
}

/** "4:17" o "1:02:03" → segundos; null si viene vacío o raro. */
export function parseDuration(s: string | undefined): number | null {
  if (!s) return null;
  const parts = s.trim().split(":").map(Number);
  if (parts.length < 2 || parts.some((n) => !Number.isFinite(n))) return null;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

/** Suma de duraciones; null si falta alguna (mejor descartar que mostrar una duración falsa). */
export function totalSeconds(lengths: readonly (number | null)[]): number | null {
  if (lengths.length === 0 || lengths.some((l) => l === null)) return null;
  return Math.round(lengths.reduce<number>((a, b) => a + b!, 0));
}

/** Cuantiles para proponer límites de rangos con la distribución real. */
export function quantiles(values: readonly number[], parts: number): number[] {
  const v = values.slice().sort((a, b) => a - b);
  if (v.length === 0) return [];
  return Array.from({ length: parts - 1 }, (_, i) => v[Math.floor(((i + 1) * v.length) / parts)]!);
}

/** Un resultado de la búsqueda de release groups de MusicBrainz. */
export interface MbRgHit {
  id: string;
  score?: number;
  title: string;
  "primary-type"?: string;
  "artist-credit"?: { name: string; joinphrase?: string; artist?: { name: string } }[];
}

/**
 * Para discos sin enlace Discogs → MusicBrainz: elige el release group de la búsqueda cuyo
 * título y artista coinciden exactamente (sin tildes ni mayúsculas) con los de Discogs.
 * Si hay varios, prefiere los de tipo Album y luego el de mayor puntaje. Sin coincidencia, null.
 */
export function matchReleaseGroup(hits: readonly MbRgHit[], title: string, artist: string): string | null {
  const t = normalize(title);
  const a = normalize(artist);
  const credit = (h: MbRgHit) => (h["artist-credit"] ?? []).map((c) => c.name + (c.joinphrase ?? "")).join("");
  const firstArtist = (h: MbRgHit) => h["artist-credit"]?.[0]?.artist?.name ?? h["artist-credit"]?.[0]?.name ?? "";
  const ok = hits.filter(
    (h) => normalize(h.title) === t && (normalize(credit(h)) === a || normalize(firstArtist(h)) === a),
  );
  ok.sort(
    (x, y) =>
      Number(y["primary-type"] === "Album") - Number(x["primary-type"] === "Album") || (y.score ?? 0) - (x.score ?? 0),
  );
  return ok[0]?.id ?? null;
}

/** Escapa un texto para usarlo entre comillas en una consulta Lucene de MusicBrainz. */
export function luceneQuote(s: string): string {
  return `"${s.replace(/[\\"]/g, "\\$&")}"`;
}
