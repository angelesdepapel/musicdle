/**
 * De dónde salen los discos candidatos: búsquedas de Discogs (por estilo, género, país o años)
 * ordenadas por "want" (cuánta gente lo busca), que favorece discos de culto.
 *
 * Los pesos salen del cuestionario de Gabriel (2026-12-08). Cada familia tiene una cuota de
 * discos por ronda según cuánto la quiere (poco = 2, normal = 5, mucho = 10); dentro de la
 * familia, los estilos destacados pesan el triple que el resto, y si la familia está en "poco"
 * solo entran los destacados. Editar FAMILIES es la forma de cambiar el perfil del catálogo.
 */

export interface Query {
  /** Estilo de Discogs. */
  style?: string;
  /** Género de Discogs (solo o junto al estilo). */
  genre?: string;
  /** País de la edición en Discogs ("Chile", "Argentina"...). */
  country?: string;
  /** Año o rango ("2014-2025"). */
  year?: string;
  /** Nombre para mostrar (si no, se arma con los campos). */
  label?: string;
}

export interface Seed extends Query {
  family: string;
  /** Discos por ronda; puede ser fraccionario (0,5 = uno cada dos rondas). */
  weight: number;
}

type Amount = 0 | 1 | 2 | 3;

interface Family {
  name: string;
  amount: Amount;
  /** [consulta, destacado] */
  items: [Query, boolean][];
}

const BUDGET: Record<Amount, number> = { 0: 0, 1: 2, 2: 5, 3: 10 };
const HIGHLIGHT_SHARE = 3;

const s = (style: string): Query => ({ style });
const cl = (genre: string, label: string): Query => ({ genre, country: "Chile", label });
const rockIn = (country: string, label: string): Query => ({ genre: "Rock", country, label });

/** Destacados primero (true), luego el resto (false). */
function fam(name: string, amount: Amount, highlighted: Query[], rest: Query[]): Family {
  return { name, amount, items: [...highlighted.map((q) => [q, true] as [Query, boolean]), ...rest.map((q) => [q, false] as [Query, boolean])] };
}

export const FAMILIES: Family[] = [
  fam("Rock", 3,
    ["Alternative Rock", "Indie Rock", "Art Rock", "Prog Rock", "Psychedelic Rock", "Garage Rock", "Classic Rock", "Hard Rock", "Folk Rock", "Britpop", "Grunge", "Krautrock", "Space Rock", "Stoner Rock", "Post Rock", "Math Rock", "Noise Rock", "Lo-Fi", "Slowcore"].map(s),
    ["Blues Rock", "Southern Rock", "Glam", "Surf", "Rockabilly"].map(s)),
  fam("Post-punk y shoegaze", 3,
    ["Shoegaze", "Dream Pop", "Ethereal", "Noise Pop", "Post-Punk", "Coldwave", "Darkwave", "Gothic Rock", "Minimal Wave", "New Wave", "No Wave", "Neofolk"].map(s),
    ["Deathrock"].map(s)),
  fam("Punk, hardcore y emo", 3,
    [
      ...["Punk", "Pop Punk", "Crust", "Melodic Hardcore", "Post-Hardcore", "Emo", "Midwest Emo", "Screamo", "Mathcore", "Grindcore"].map(s),
      { style: "Hardcore", genre: "Rock" },
      // Extra pedido: screamo y emo latinoamericanos (Discogs tiene pocos, se agotan rápido).
      ...["Chile", "Argentina", "Mexico", "Brazil", "Peru", "Colombia"].map((country) => ({ style: "Emo", country })),
      ...["Chile", "Brazil"].map((country) => ({ style: "Screamo", country })),
    ],
    ["Oi"].map(s)),
  fam("Metal", 2,
    ["Heavy Metal", "Thrash", "Black Metal", "Atmospheric Black Metal", "Depressive Black Metal", "Post-Black Metal", "Blackgaze", "Death Metal", "Deathcore", "Sludge Metal", "Progressive Metal", "Gothic Metal", "Industrial Metal", "Nu Metal", "Metalcore"].map(s),
    ["Speed Metal", "Power Metal", "Technical Death Metal", "Melodic Death Metal", "Doom Metal", "Funeral Doom Metal", "Stoner Metal", "Post-Metal", "Avantgarde Metal", "Folk Metal", "Dungeon Synth"].map(s)),
  fam("Pop", 2,
    [
      ...["Synth-pop", "Indie Pop"].map(s),
      { style: "Indie Pop", genre: "Electronic", label: "Indietronica" },
      ...["Art Pop", "Baroque Pop", "Vocal", "Europop", "Bubblegum", "Electroclash", "Hyperpop", "City Pop", "J-pop", "K-pop"].map(s),
    ],
    ["Chanson", "Kayōkyoku", "Ballad"].map(s)),
  fam("Electrónica", 3,
    ["Ambient", "IDM", "Glitch", "Techno", "House", "Deep House", "Acid House", "Trance", "Electro", "Jungle", "Drum n Bass", "Dubstep", "Trip Hop", "Vaporwave", "Witch House", "Breakcore"].map(s),
    ["Breakbeat", "Big Beat", "UK Garage", "Footwork", "Downtempo", "Chillwave", "Synthwave", "Gabber", "Leftfield", "Berlin-School", "Chiptune"].map(s)),
  fam("Industrial y experimental", 2,
    ["Industrial", "Avantgarde", "Drone", "Spoken Word"].map(s),
    ["EBM", "Experimental", "Noise", "Power Electronics", "Dark Ambient", "Musique Concrète", "Sound Collage", "Plunderphonics", "Field Recording"].map(s)),
  fam("Hip hop", 3,
    [
      ...["Boom Bap", "Conscious"].map(s),
      { style: "Abstract", genre: "Hip Hop" },
      s("Jazzy Hip-Hop"),
      { style: "Experimental", genre: "Hip Hop", label: "Experimental Hip Hop" },
      ...["Gangsta", "Trap", "Cloud Rap", "Emo Rap", "Horrorcore"].map(s),
    ],
    [...["Hardcore Hip-Hop", "G-Funk", "Pop Rap", "Crunk", "Bounce", "Drill", "Grime", "Turntablism"].map(s), { style: "Instrumental", genre: "Hip Hop" }]),
  fam("Soul, funk y R&B", 2,
    ["Soul", "Neo Soul", "Funk", "Rhythm & Blues", "Contemporary R&B"].map(s),
    ["P.Funk", "Swingbeat", "Gospel", "Disco", "Italo-Disco", "Nu-Disco", "Afrobeat"].map(s)),
  fam("Jazz", 1,
    ["Free Jazz", "Avant-garde Jazz", "Spiritual Jazz", "Dark Jazz", "Free Improvisation", "Bop", "Cool Jazz", "Soul-Jazz", "Jazz-Funk", "Smooth Jazz", "Latin Jazz"].map(s),
    []),
  fam("Blues, folk y country", 1,
    [],
    ["Delta Blues", "Country Blues", "Chicago Blues", "Electric Blues", "Folk", "Acoustic", "Country", "Country Rock", "Bluegrass", "Celtic"].map(s)),
  fam("Chile", 3,
    [
      cl("Rock", "Rock chileno"),
      cl("Pop", "Pop chileno"),
      cl("Electronic", "Electrónica chilena"),
      cl("Hip Hop", "Hip hop chileno"),
      // Extra pedido: harta música chilena de 2014 en adelante.
      { country: "Chile", year: "2014-2025", label: "Chile 2014–2025" },
    ],
    [cl("Folk, World, & Country", "Folclor chileno"), cl("Latin", "Música latina chilena"), cl("Jazz", "Jazz chileno")]),
  fam("Latinoamérica, España y Brasil", 2,
    ["Salsa", "Cumbia", "Reggaeton"].map(s),
    [
      rockIn("Argentina", "Rock argentino"),
      rockIn("Mexico", "Rock mexicano"),
      rockIn("Spain", "Rock español"),
      rockIn("Peru", "Rock peruano"),
      rockIn("Uruguay", "Rock uruguayo"),
      rockIn("Colombia", "Rock colombiano"),
      rockIn("Brazil", "Rock brasileño"),
      { genre: "Pop", country: "Argentina", label: "Pop argentino" },
      ...["Nueva Cancion", "Nueva Trova", "Andean", "Tango", "Bolero", "Son", "Boogaloo", "Afro-Cuban", "Tropical", "MPB", "Bossa Nova", "Samba", "Baião", "Forró"].map(s),
    ]),
  fam("Música del mundo", 1,
    ["Reggae", "Flamenco"].map(s),
    ["Dub", "Ska", "Rocksteady", "Dancehall", "Highlife", "Raï", "Fado", "Klezmer", "Enka", "Bollywood", "Gamelan", "Qawwali"].map(s)),
  fam("Clásica y bandas sonoras", 1,
    ["Soundtrack", "Musical"].map(s),
    ["Baroque", "Romantic", "Opera", "Modern Classical", "Contemporary", "Neo-Classical", "Minimal", "Score"].map(s)),
];

/** Convierte las familias en semillas con su peso por ronda. */
export function familySeeds(families: readonly Family[]): Seed[] {
  const out: Seed[] = [];
  for (const f of families) {
    const budget = BUDGET[f.amount];
    // En "poco" solo entran los destacados.
    const items = f.amount === 1 ? f.items.filter(([, h]) => h) : f.items;
    if (budget === 0 || items.length === 0) continue;
    const shares = items.reduce((n, [, h]) => n + (h ? HIGHLIGHT_SHARE : 1), 0);
    for (const [q, h] of items) out.push({ ...q, family: f.name, weight: (budget * (h ? HIGHLIGHT_SHARE : 1)) / shares });
  }
  return out;
}

export const SEEDS: Seed[] = familySeeds(FAMILIES);

export function seedLabel(q: Query): string {
  if (q.label) return q.label;
  return [q.style, q.genre && `(${q.genre})`, q.country && `· ${q.country}`, q.year && `· ${q.year}`]
    .filter(Boolean)
    .join(" ");
}

/**
 * Mezcla las listas de candidatos por ronda: cada semilla acumula su peso y, cuando junta 1 o
 * más, aporta esa cantidad de discos nuevos (sin repetir). Sigue hasta `target` o hasta agotar
 * todas las listas. `next(i)` entrega el siguiente candidato de la semilla i (o null si se agotó).
 */
export async function roundRobin<T extends { id: number }>(
  seeds: readonly { weight: number }[],
  next: (i: number) => Promise<T | null>,
  target: number,
): Promise<T[]> {
  const out: T[] = [];
  const seen = new Set<number>();
  const exhausted = new Set<number>();
  const credit = seeds.map(() => 0);
  const active = seeds.filter((s) => s.weight > 0).length;
  while (out.length < target && exhausted.size < active) {
    for (let i = 0; i < seeds.length && out.length < target; i++) {
      if (exhausted.has(i) || seeds[i]!.weight <= 0) continue;
      credit[i]! += seeds[i]!.weight;
      while (credit[i]! >= 1 && out.length < target) {
        const c = await next(i);
        if (c === null) {
          exhausted.add(i);
          break;
        }
        if (seen.has(c.id)) continue;
        seen.add(c.id);
        out.push(c);
        credit[i]! -= 1;
      }
    }
  }
  return out;
}
