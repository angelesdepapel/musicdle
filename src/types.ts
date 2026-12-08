import type { Category } from "./logic/compare.ts";

/** Un disco del catálogo, ya normalizado por scripts/build-catalog.ts. */
export interface Album {
  /** MBID del release group de MusicBrainz. */
  id: string;
  title: string;
  artist: string;
  /** Año del primer lanzamiento (MusicBrainz). */
  year: number;
  /** Idioma como subetiqueta BCP 47 ("en", "es", "ja"...); null si es instrumental o no se sabe. */
  language: string | null;
  /** Géneros de Discogs ("Rock", "Electronic"...). */
  genres: string[];
  /** Estilos de Discogs ("Shoegaze", "Post-Punk"...). */
  styles: string[];
  /** País del artista, ISO 3166-1 alfa-2 ("CL", "GB"); null si no se sabe. */
  country: string | null;
  /** Cantidad de reediciones: versiones del master en Discogs menos la original. */
  reissues: number;
  /** Canciones de la edición original. */
  tracks: number;
  /** Duración total de la edición original, en segundos. */
  durationSec: number;
  /** Nota promedio de la comunidad de Discogs (1–5). */
  rating: number;
  /** Cantidad de ratings en Discogs (popularidad). */
  ratingCount: number;
  /** Color predominante de la carátula, "#rrggbb". */
  coverColor: string;
  /** URL de la carátula (Cover Art Archive o Discogs), opcional. */
  coverUrl?: string;
  /** Id del master de Discogs (para depurar). */
  discogsId?: number;
  /** Categorías sin dato (solo en el modo aleatorio): se muestran "—" y cuentan como lejos. */
  missing?: Category[];
}

export interface Catalog {
  generatedAt: string;
  /** true mientras usamos el catálogo inventado para desarrollar la UI. */
  sample?: boolean;
  albums: Album[];
}
