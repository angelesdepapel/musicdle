/**
 * Modo cadena: se parte de un disco base y cada pregunta pide otro disco que cumpla una
 * condición respecto de la base ("del mismo año", "2 años más viejo"...). La respuesta correcta
 * pasa a ser la nueva base. Se juega hasta perder las vidas.
 */
import type { Album } from "../types.ts";
import { colorFamily } from "./color.ts";
import { countryName, languageName } from "./compare.ts";

export const LIVES = 3;

export type Question =
  | { kind: "sameYear" }
  | { kind: "older"; years: number }
  | { kind: "newer"; years: number }
  | { kind: "sameDecade" }
  | { kind: "sameArtist" }
  | { kind: "otherArtistSameCountry" }
  | { kind: "sameLanguage" }
  | { kind: "sharesStyle" }
  | { kind: "sameColor" };

const decade = (y: number) => Math.floor(y / 10) * 10;
const tags = (a: Album) => (a.styles.length > 0 ? a.styles : a.genres);

/** ¿`cand` responde bien la pregunta `q` sobre `base`? Nunca vale el mismo disco. */
export function satisfies(q: Question, base: Album, cand: Album): boolean {
  if (cand.id === base.id) return false;
  switch (q.kind) {
    case "sameYear":
      return cand.year === base.year;
    case "older":
      return cand.year === base.year - q.years;
    case "newer":
      return cand.year === base.year + q.years;
    case "sameDecade":
      return decade(cand.year) === decade(base.year);
    case "sameArtist":
      return cand.artist === base.artist;
    case "otherArtistSameCountry":
      return base.country !== null && cand.country === base.country && cand.artist !== base.artist;
    case "sameLanguage":
      return base.language !== null && cand.language === base.language;
    case "sharesStyle": {
      const t = new Set(tags(base));
      return tags(cand).some((x) => t.has(x));
    }
    case "sameColor":
      return colorFamily(cand.coverColor) === colorFamily(base.coverColor);
  }
}

/** Texto de la pregunta (la base se muestra aparte, con sus datos). */
export function questionText(q: Question): string {
  switch (q.kind) {
    case "sameYear":
      return "Un disco del mismo año";
    case "older":
      return `Un disco ${q.years === 1 ? "1 año" : `${q.years} años`} más antiguo`;
    case "newer":
      return `Un disco ${q.years === 1 ? "1 año" : `${q.years} años`} más nuevo`;
    case "sameDecade":
      return "Un disco de la misma década";
    case "sameArtist":
      return "Otro disco del mismo artista";
    case "otherArtistSameCountry":
      return "Un disco de otro artista del mismo país";
    case "sameLanguage":
      return "Un disco en el mismo idioma";
    case "sharesStyle":
      return "Un disco que comparta algún género";
    case "sameColor":
      return "Un disco con la carátula del mismo color";
  }
}

/**
 * Peso de cada pregunta: las que tienen cientos de respuestas fáciles (inglés, Estados Unidos)
 * salen menos; "mismo artista" sale seguido porque es la más entretenida cuando se puede.
 */
function weight(q: Question, base: Album): number {
  switch (q.kind) {
    case "sameArtist":
      return 3;
    case "sameLanguage":
      return base.language === "en" ? 0.3 : 2;
    case "otherArtistSameCountry":
      return base.country === "US" || base.country === "GB" ? 0.4 : 2;
    case "sameDecade":
      return 0.6;
    case "sameColor":
      return 0.7;
    default:
      return 1;
  }
}

const ALL: Question[] = [
  { kind: "sameYear" },
  ...[1, 2, 3, 5].map((years): Question => ({ kind: "older", years })),
  ...[1, 2, 3, 5].map((years): Question => ({ kind: "newer", years })),
  { kind: "sameDecade" },
  { kind: "sameArtist" },
  { kind: "otherArtistSameCountry" },
  { kind: "sameLanguage" },
  { kind: "sharesStyle" },
  { kind: "sameColor" },
];

/** Respuestas que mínimo debe tener una pregunta para salir (mismo artista: basta una). */
const MIN_ANSWERS = 3;

/**
 * Elige la siguiente pregunta para `base`: solo entre las que tienen respuestas en el catálogo
 * que no se hayan usado ya en la cadena, sin repetir el tipo de la anterior. null si no hay.
 */
export function nextQuestion(
  base: Album,
  albums: readonly Album[],
  used: ReadonlySet<string>,
  previous: Question | null,
  rand: () => number,
): Question | null {
  const options = ALL.filter((q) => q.kind !== previous?.kind)
    .map((q) => {
      let n = 0;
      for (const a of albums) if (!used.has(a.id) && satisfies(q, base, a)) n++;
      return { q, n };
    })
    .filter(({ q, n }) => n >= (q.kind === "sameArtist" ? 1 : MIN_ANSWERS));
  if (options.length === 0) return null;
  // Con varias de años disponibles, que no tapen al resto: se reparte su peso entre ellas.
  const yearish = options.filter(({ q }) => q.kind === "older" || q.kind === "newer").length;
  const weights = options.map(({ q }) =>
    q.kind === "older" || q.kind === "newer" ? (weight(q, base) * 2) / yearish : weight(q, base),
  );
  const total = weights.reduce((s, w) => s + w, 0);
  let r = rand() * total;
  for (let i = 0; i < options.length; i++) {
    r -= weights[i]!;
    if (r < 0) return options[i]!.q;
  }
  return options[options.length - 1]!.q;
}

/** Por qué una respuesta no sirve, para mostrarle al jugador el dato que falló. */
export function whyNot(q: Question, cand: Album): string {
  switch (q.kind) {
    case "sameYear":
    case "older":
    case "newer":
    case "sameDecade":
      return `es de ${cand.year}`;
    case "sameArtist":
      return `es de ${cand.artist}`;
    case "otherArtistSameCountry":
      return cand.country ? `es de ${countryName(cand.country)}` : "no se sabe de qué país es";
    case "sameLanguage":
      return cand.language ? `está en ${languageName(cand.language)}` : "es instrumental";
    case "sharesStyle":
      return `es ${tags(cand).join(", ") || "de otro género"}`;
    case "sameColor":
      return `su carátula es ${colorFamily(cand.coverColor)}`;
  }
}
