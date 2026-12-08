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
  /** Nota promedio en Discogs (1–5) de la edición más coleccionada. */
  rating: number;
  /** Personas que tienen el disco en su colección en Discogs, sumando ediciones (popularidad). */
  collectors: number;
  /** Color predominante de la carátula, "#rrggbb". */
  coverColor: string;
  /** URL de la carátula (Cover Art Archive o Discogs), opcional. */
  coverUrl?: string;
  /** Id del master de Discogs (para depurar). */
  discogsId?: number;
}

export interface Catalog {
  generatedAt: string;
  /** true mientras usamos el catálogo inventado para desarrollar la UI. */
  sample?: boolean;
  albums: Album[];
}
