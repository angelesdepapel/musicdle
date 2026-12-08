/**
 * De dónde salen los discos candidatos: búsquedas de Discogs por estilo (o género),
 * ordenadas por "want" (cuánta gente lo busca), que favorece discos de culto.
 *
 * Prioridad 3: lo que se escucha en RYM y similares; se toman 3 discos por ronda.
 * Prioridad 1: anclas reconocibles de otros géneros; 1 disco por ronda.
 * Editar esta lista es la forma de cambiar el perfil del catálogo.
 */

export interface Seed {
  /** Nombre del estilo en Discogs (o género si `genreOnly`). */
  style?: string;
  genre?: string;
  weight: number;
}

const A = 3;
const B = 1;

export const SEEDS: Seed[] = [
  // --- emo / hardcore ---
  { style: "Midwest Emo", weight: A },
  { style: "Emo", genre: "Rock", weight: A },
  { style: "Post-Hardcore", weight: A },
  { style: "Screamo", weight: A },
  { style: "Math Rock", weight: A },
  { style: "Mathcore", weight: A },
  { style: "Hardcore", genre: "Rock", weight: A },
  // --- metal extremo ---
  { style: "Black Metal", weight: A },
  { style: "Atmospheric Black Metal", weight: A },
  { style: "Depressive Black Metal", weight: A },
  { style: "Post-Black Metal", weight: A },
  { style: "Blackgaze", weight: A },
  { style: "Death Metal", weight: A },
  { style: "Doom Metal", weight: A },
  { style: "Funeral Doom Metal", weight: A },
  { style: "Sludge Metal", weight: A },
  { style: "Post-Metal", weight: A },
  { style: "Grindcore", weight: A },
  { style: "Avantgarde Metal", weight: A },
  { style: "Progressive Metal", weight: A },
  { style: "Dungeon Synth", weight: A },
  // --- shoegaze / dream pop / slowcore ---
  { style: "Shoegaze", weight: A },
  { style: "Dream Pop", weight: A },
  { style: "Ethereal", weight: A },
  { style: "Slowcore", weight: A },
  { style: "Noise Pop", weight: A },
  { style: "Noise Rock", weight: A },
  { style: "Post Rock", weight: A },
  // --- post-punk y alrededores ---
  { style: "Post-Punk", weight: A },
  { style: "Coldwave", weight: A },
  { style: "Darkwave", weight: A },
  { style: "Deathrock", weight: A },
  { style: "Minimal Wave", weight: A },
  { style: "Neofolk", weight: A },
  // --- indie / art / experimental ---
  { style: "Indie Rock", weight: A },
  { style: "Lo-Fi", weight: A },
  { style: "Art Rock", weight: A },
  { style: "Prog Rock", weight: A },
  { style: "Psychedelic Rock", weight: A },
  { style: "Krautrock", weight: A },
  { style: "Avantgarde", weight: A },
  { style: "Experimental", weight: A },
  { style: "Musique Concrète", weight: A },
  { style: "Modern Classical", weight: A },
  // --- electrónica ---
  { style: "IDM", weight: A },
  { style: "Ambient", weight: A },
  { style: "Dark Ambient", weight: A },
  { style: "Drone", weight: A },
  { style: "Glitch", weight: A },
  { style: "Breakcore", weight: A },
  { style: "Jungle", weight: A },
  { style: "Footwork", weight: A },
  { style: "Plunderphonics", weight: A },
  { style: "Vaporwave", weight: A },
  { style: "Witch House", weight: A },
  { style: "Hyperpop", weight: A },
  { style: "Trip Hop", weight: A },
  // --- jazz ---
  { style: "Free Jazz", weight: A },
  { style: "Avant-garde Jazz", weight: A },
  { style: "Spiritual Jazz", weight: A },
  { style: "Dark Jazz", weight: A },
  // --- hip hop / soul ---
  { style: "Abstract", genre: "Hip Hop", weight: A },
  { style: "Jazzy Hip-Hop", weight: A },
  { style: "Conscious", weight: A },
  { style: "Boom Bap", weight: A },
  { style: "Neo Soul", weight: A },
  // --- Latinoamérica ---
  { style: "MPB", weight: A },
  { style: "Bossa Nova", weight: A },
  { style: "Nueva Cancion", weight: A },

  // ====== anclas ======
  { style: "Alternative Rock", weight: B },
  { style: "Grunge", weight: B },
  { style: "Pop Rock", weight: B },
  { style: "Punk", weight: B },
  { style: "Garage Rock", weight: B },
  { style: "Classic Rock", weight: B },
  { style: "Blues Rock", weight: B },
  { style: "Folk Rock", weight: B },
  { style: "Soft Rock", weight: B },
  { style: "Stoner Rock", weight: B },
  { style: "Space Rock", weight: B },
  { style: "Gothic Rock", weight: B },
  { style: "New Wave", weight: B },
  { style: "Synth-pop", weight: B },
  { style: "Indie Pop", weight: B },
  { style: "Heavy Metal", weight: B },
  { style: "Thrash", weight: B },
  { style: "Nu Metal", weight: B },
  { style: "Metalcore", weight: B },
  { style: "Industrial", weight: B },
  { style: "Industrial Metal", weight: B },
  { style: "Electro", weight: B },
  { style: "Techno", weight: B },
  { style: "House", weight: B },
  { style: "Downtempo", weight: B },
  { style: "Dubstep", weight: B },
  { style: "Chiptune", weight: B },
  { style: "Soul", weight: B },
  { style: "Funk", weight: B },
  { style: "Gangsta", weight: B },
  { style: "Hardcore Hip-Hop", weight: B },
  { style: "Pop Rap", weight: B },
  { style: "Trap", weight: B },
  { style: "Instrumental", genre: "Hip Hop", weight: B },
  { style: "Reggae", weight: B },
  { style: "Dub", weight: B },
  { style: "Hard Bop", weight: B },
  { style: "Cool Jazz", weight: B },
  { style: "Modal", weight: B },
  { style: "Post Bop", weight: B },
  { style: "Fusion", weight: B },
  { style: "Samba", weight: B },
  { style: "Cumbia", weight: B },
  { genre: "Latin", weight: B },
  { genre: "Pop", weight: B },
];

export function seedLabel(s: Seed): string {
  return [s.style, s.genre && `(${s.genre})`].filter(Boolean).join(" ");
}

/**
 * Mezcla las listas de candidatos por ronda: en cada ronda cada semilla aporta `weight`
 * discos nuevos (sin repetir), hasta juntar `target` o agotar todas las listas.
 * `next(i)` entrega el siguiente candidato de la semilla i (o null si se agotó).
 */
export async function roundRobin<T extends { id: number }>(
  seeds: readonly Seed[],
  next: (i: number) => Promise<T | null>,
  target: number,
): Promise<T[]> {
  const out: T[] = [];
  const seen = new Set<number>();
  const exhausted = new Set<number>();
  while (out.length < target && exhausted.size < seeds.length) {
    for (let i = 0; i < seeds.length && out.length < target; i++) {
      if (exhausted.has(i)) continue;
      let taken = 0;
      while (taken < seeds[i]!.weight && out.length < target) {
        const c = await next(i);
        if (c === null) {
          exhausted.add(i);
          break;
        }
        if (seen.has(c.id)) continue;
        seen.add(c.id);
        out.push(c);
        taken++;
      }
    }
  }
  return out;
}
