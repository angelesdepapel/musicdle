import type { Album } from "../types.ts";
import {
  type BucketSpec,
  bucketLabel,
  bucketOf,
  DURATION,
  RATING_COUNT,
  RATING,
  REISSUES,
  TRACKS,
} from "./buckets.ts";
import { areNeighborFamilies, colorFamily } from "./color.ts";

/** correcto = verde, cerca = amarillo, lejos = rojo. */
export type Verdict = "correcto" | "cerca" | "lejos";

/** Hacia dónde está el disco secreto respecto del intento: "mas" = el secreto es mayor. */
export type Direction = "mas" | "menos" | null;

export const CATEGORIES = [
  "year",
  "language",
  "genre",
  "country",
  "reissues",
  "tracks",
  "duration",
  "rating",
  "votes",
  "color",
] as const;

export type Category = (typeof CATEGORIES)[number];


export const CATEGORY_NAMES: Record<Category, string> = {
  year: "Año",
  language: "Idioma",
  genre: "Género",
  country: "País",
  reissues: "Reediciones",
  tracks: "Canciones",
  duration: "Duración",
  rating: "Nota",
  votes: "Votos",
  color: "Color",
};

export interface Cell {
  category: Category;
  verdict: Verdict;
  direction: Direction;
}

/** Diferencia de años que todavía cuenta como "cerca". */
export const YEAR_NEAR = 5;

function direction(guess: number, secret: number): Direction {
  if (secret > guess) return "mas";
  if (secret < guess) return "menos";
  return null;
}

function compareBucketed(guess: number, secret: number, s: BucketSpec): Omit<Cell, "category"> {
  const bg = bucketOf(guess, s);
  const bs = bucketOf(secret, s);
  if (bg === bs) return { verdict: "correcto", direction: null };
  return {
    verdict: Math.abs(bg - bs) === 1 ? "cerca" : "lejos",
    direction: bs > bg ? "mas" : "menos",
  };
}

function compareExact<T>(guess: T, secret: T): Omit<Cell, "category"> {
  return { verdict: guess === secret ? "correcto" : "lejos", direction: null };
}

function sameSet(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const sb = new Set(b);
  return a.every((x) => sb.has(x));
}

function overlaps(a: readonly string[], b: readonly string[]): boolean {
  const sb = new Set(b);
  return a.some((x) => sb.has(x));
}

/**
 * Género: verde si los estilos son los mismos (o, sin estilos, los géneros);
 * amarillo si comparten algún estilo o género; rojo si no comparten nada.
 */
function compareGenre(guess: Album, secret: Album): Omit<Cell, "category"> {
  const useStyles = guess.styles.length > 0 && secret.styles.length > 0;
  const exact = useStyles
    ? sameSet(guess.styles, secret.styles)
    : sameSet(guess.genres, secret.genres);
  if (exact) return { verdict: "correcto", direction: null };
  const partial = overlaps(guess.styles, secret.styles) || overlaps(guess.genres, secret.genres);
  return { verdict: partial ? "cerca" : "lejos", direction: null };
}

function compareColor(guess: string, secret: string): Omit<Cell, "category"> {
  const fg = colorFamily(guess);
  const fs = colorFamily(secret);
  if (fg === fs) return { verdict: "correcto", direction: null };
  return { verdict: areNeighborFamilies(fg, fs) ? "cerca" : "lejos", direction: null };
}

export function compareCategory(category: Category, guess: Album, secret: Album): Cell {
  // Dato faltante (p. ej. un intento sin duración en MusicBrainz): rojo, sin flecha.
  if (guess.missing?.includes(category) || secret.missing?.includes(category)) {
    return { category, verdict: "lejos", direction: null };
  }
  let r: Omit<Cell, "category">;
  switch (category) {
    case "year": {
      const diff = Math.abs(guess.year - secret.year);
      r = {
        verdict: diff === 0 ? "correcto" : diff <= YEAR_NEAR ? "cerca" : "lejos",
        direction: direction(guess.year, secret.year),
      };
      break;
    }
    case "language":
      r = compareExact(guess.language, secret.language);
      break;
    case "genre":
      r = compareGenre(guess, secret);
      break;
    case "country":
      r = compareExact(guess.country, secret.country);
      break;
    case "reissues":
      r = compareBucketed(guess.reissues, secret.reissues, REISSUES);
      break;
    case "tracks":
      r = compareBucketed(guess.tracks, secret.tracks, TRACKS);
      break;
    case "duration":
      r = compareBucketed(guess.durationSec, secret.durationSec, DURATION);
      break;
    case "rating":
      r = compareBucketed(guess.rating, secret.rating, RATING);
      break;
    case "votes":
      r = compareBucketed(guess.ratingCount, secret.ratingCount, RATING_COUNT);
      break;
    case "color":
      r = compareColor(guess.coverColor, secret.coverColor);
      break;
  }
  return { category, ...r };
}

export function compareAlbums(
  guess: Album,
  secret: Album,
  categories: readonly Category[] = CATEGORIES,
): Cell[] {
  return categories.map((c) => compareCategory(c, guess, secret));
}

/** Texto que se muestra en la celda de una categoría para un disco. */
export function displayValue(category: Category, a: Album): string {
  if (a.missing?.includes(category)) return "—";
  switch (category) {
    case "year":
      return String(a.year);
    case "language":
      return a.language ? languageName(a.language) : "—";
    case "genre":
      return (a.styles.length > 0 ? a.styles : a.genres).join(", ") || "—";
    case "country":
      return a.country ? countryName(a.country) : "—";
    case "reissues":
      return bucketLabel(a.reissues, REISSUES);
    case "tracks":
      return bucketLabel(a.tracks, TRACKS);
    case "duration":
      return bucketLabel(a.durationSec, DURATION);
    case "rating":
      return bucketLabel(a.rating, RATING);
    case "votes":
      return bucketLabel(a.ratingCount, RATING_COUNT);
    case "color":
      return colorFamily(a.coverColor);
  }
}

const languages = new Intl.DisplayNames(["es"], { type: "language" });
const regions = new Intl.DisplayNames(["es"], { type: "region" });

export function languageName(code: string): string {
  try {
    return languages.of(code) ?? code;
  } catch {
    return code;
  }
}

export function countryName(code: string): string {
  try {
    return regions.of(code) ?? code;
  } catch {
    return code;
  }
}
