import type { Album } from "../src/types.ts";

/** Disco inventado con valores por defecto; se pisan los campos que importan en cada test. */
export function album(over: Partial<Album> = {}): Album {
  return {
    id: "00000000-0000-0000-0000-000000000000",
    title: "Disco",
    artist: "Artista",
    year: 2000,
    language: "en",
    genres: ["Rock"],
    styles: ["Indie Rock"],
    country: "GB",
    reissues: 0,
    tracks: 11,
    durationSec: 45 * 60,
    rating: 3.9,
    collectors: 5_000,
    coverColor: "#000000",
    ...over,
  };
}
