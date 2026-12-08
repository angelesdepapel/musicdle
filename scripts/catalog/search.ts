/** Búsqueda de Discogs por estilo, ordenada por "want". La usan el catálogo y el pool aleatorio. */
import type { Seed } from "./seeds.ts";

export const DG = "https://api.discogs.com";

export interface DgSearchResult {
  id: number;
  title: string;
  format?: string[];
  cover_image?: string;
  community?: { have?: number; want?: number };
}

export interface DgSearch {
  pagination: { page: number; pages: number };
  results: DgSearchResult[];
}

export function searchUrl(seed: Seed, page: number): string {
  const p = new URLSearchParams({
    type: "master",
    format: "Album",
    sort: "want",
    sort_order: "desc",
    per_page: "100",
    page: String(page),
  });
  if (seed.style) p.set("style", seed.style);
  if (seed.genre) p.set("genre", seed.genre);
  return `${DG}/database/search?${p}`;
}

/** Descarta recopilaciones, "Various" y cosas que no son discos de estudio de un artista. */
export function acceptable(r: DgSearchResult): boolean {
  const fmt = (r.format ?? []).map((f) => f.toLowerCase());
  if (fmt.includes("compilation") || fmt.includes("mixed")) return false;
  if (/^various\b/i.test(r.title)) return false;
  return true;
}
