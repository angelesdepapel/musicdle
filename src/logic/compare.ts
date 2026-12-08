import type { Album } from "../types.ts";
import {
  type BucketSpec,
  bucketLabel,
  bucketOf,
  DURATION,
  COLLECTORS,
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
  "collectors",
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
  collectors: "Coleccionistas",
  color: "Color",
};

const NEAR_RANGE = "Amarillo: rango vecino. La flecha dice si el disco del día tiene más (↑) o menos (↓).";

/** Lo que muestra el tooltip de cada encabezado. */
export const CATEGORY_DESCRIPTIONS: Record<Category, string> = {
  year: "Año del primer lanzamiento. Amarillo: a 5 años o menos. La flecha dice si el disco del día es más nuevo (↑) o más antiguo (↓).",
  language: "Idioma principal de las letras, según MusicBrainz. Los instrumentales salen con —.",
  genre: "Estilos del disco en Discogs. Verde: los mismos; amarillo: comparte alguno.",
  country: "País de origen del artista, según MusicBrainz.",
  reissues:
    "Ediciones especiales que tuvo el disco después del original: deluxe, expandidas, de aniversario " +
    "o remasterizadas (Discogs). Se cuentan por año: un remaster que sale en CD y vinilo el mismo año es una. " +
    NEAR_RANGE,
  tracks: "Canciones de la edición original. " + NEAR_RANGE,
  duration: "Duración de la edición original. " + NEAR_RANGE,
  rating: "Nota promedio en Discogs (de 1 a 5), de la edición con más coleccionistas. " + NEAR_RANGE,
  collectors: "Cuántas personas tienen el disco en su colección de Discogs, sumando todas las ediciones. " + NEAR_RANGE,
  color: "Color predominante de la carátula. Amarillo: color vecino (por ejemplo, rojo y naranja).",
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
    case "collectors":
      r = compareBucketed(guess.collectors, secret.collectors, COLLECTORS);
      break;
    case "color":
      r = compareColor(guess.coverColor, secret.coverColor);
      break;
  }
  return { category, ...r };
}

export function compareAlbums(guess: Album, secret: Album): Cell[] {
  return CATEGORIES.map((c) => compareCategory(c, guess, secret));
}

/** Texto que se muestra en la celda de una categoría para un disco. */
export function displayValue(category: Category, a: Album): string {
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
    case "collectors":
      return bucketLabel(a.collectors, COLLECTORS);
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
