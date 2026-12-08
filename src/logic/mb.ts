/** Lógica pura para normalizar datos de MusicBrainz (y duraciones de Discogs). La usan el script del catálogo y el modo aleatorio. */
import type { Album } from "../types.ts";
import type { Category } from "./compare.ts";
import type { DiscogsParts } from "./discogs.ts";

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

// ---------- disco completo desde MusicBrainz + Discogs (modo aleatorio) ----------

export interface MbArtistCredit {
  name: string;
  joinphrase?: string;
  artist: { id: string; name: string; country?: string | null };
}

export interface MbReleaseGroup {
  id: string;
  title: string;
  "first-release-date"?: string;
  "primary-type"?: string | null;
  "secondary-types"?: string[];
  "artist-credit"?: MbArtistCredit[];
  relations?: { url?: { resource?: string } }[];
}

export interface MbTracklist {
  media?: { tracks?: { length?: number | null }[] }[];
}

export function creditName(credits: readonly MbArtistCredit[] | undefined): string {
  return (credits ?? []).map((a) => a.name + (a.joinphrase ?? "")).join("").trim() || "?";
}

export interface AlbumParts {
  rg: MbReleaseGroup;
  releases: readonly MbRelease[];
  /** La edición original con sus pistas (inc=recordings); null si no se pudo traer. */
  original: MbTracklist | null;
  cover: { hex: string; url: string } | null;
  /** null si el disco no tiene enlace a Discogs o no se pudo consultar. */
  discogs: DiscogsParts | null;
}

/**
 * Arma un Album igual que el catálogo: MusicBrainz para año, idioma, país, canciones, duración y
 * carátula; Discogs para géneros, reediciones, nota y votos. Lo que falte queda en `missing`.
 */
export function albumFromParts({ rg, releases, original, cover, discogs }: AlbumParts): Album {
  const missing: Category[] = [];
  const lengths = (original?.media ?? []).flatMap((m) => (m.tracks ?? []).map((t) => (t.length ? t.length / 1000 : null)));
  const durationSec = totalSeconds(lengths);
  if (lengths.length === 0) missing.push("tracks");
  if (durationSec === null) missing.push("duration");
  const year = Number((rg["first-release-date"] ?? "").slice(0, 4)) || discogs?.master.year || 0;
  if (!year) missing.push("year");
  if (!cover) missing.push("color");

  const genres = discogs?.master.genres ?? [];
  const styles = discogs?.master.styles ?? [];
  if (genres.length === 0 && styles.length === 0) missing.push("genre");
  if (discogs?.versions == null) missing.push("reissues");
  const rating = discogs?.release?.community?.rating;
  if (!rating || rating.count === 0) missing.push("rating", "votes");

  return {
    id: rg.id,
    title: rg.title,
    artist: creditName(rg["artist-credit"]),
    year,
    language: pickLanguage(releases),
    genres,
    styles,
    country: rg["artist-credit"]?.[0]?.artist.country ?? null,
    reissues: Math.max(0, (discogs?.versions ?? 1) - 1),
    tracks: lengths.length,
    durationSec: durationSec ?? 0,
    rating: rating ? Math.round(rating.average * 100) / 100 : 0,
    ratingCount: rating?.count ?? 0,
    coverColor: cover?.hex ?? "#000000",
    ...(cover ? { coverUrl: cover.url } : {}),
    ...(discogs ? { discogsId: discogs.master.id } : {}),
    ...(missing.length > 0 ? { missing } : {}),
  };
}

/** Escapa la sintaxis de Lucene para meter texto del usuario en una búsqueda de MusicBrainz. */
export function escapeLucene(s: string): string {
  return s.replace(/([+\-&|!(){}[\]^"~*?:\\/])/g, "\\$1");
}
