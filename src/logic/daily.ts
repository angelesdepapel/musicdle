/**
 * Elección del disco del día.
 *
 * Se baraja el catálogo una sola vez con una semilla fija y el día N toma la posición
 * N mod tamaño: así no se repite un disco hasta recorrer todo el catálogo.
 *
 * Ojo: si cambia el catálogo, cambia el orden. Cuando el catálogo sea definitivo conviene que
 * el script guarde un calendario fijo y agregar discos solo al final.
 */

/** Día 0 del juego. */
export const EPOCH = "2027-01-01";
export const SEED = 0x6d75_7369; // "musi"

const MS_PER_DAY = 86_400_000;

/** PRNG mulberry32: chico, rápido y suficiente para barajar. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** Fisher–Yates con semilla; no modifica la entrada. */
export function seededShuffle<T>(items: readonly T[], seed: number): T[] {
  const out = items.slice();
  const rand = mulberry32(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** "AAAA-MM-DD" de la fecha local del jugador (como Wordle: cambia a medianoche local). */
export function localDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Días entre EPOCH y `dateKey`; negativo si es anterior. */
export function dayNumber(dateKey: string): number {
  return Math.round((Date.parse(dateKey) - Date.parse(EPOCH)) / MS_PER_DAY);
}

/** Índice no negativo incluso para días antes de EPOCH. */
function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

/** Semillas de cada modo: cada uno recorre el catálogo en su propio orden. */
export const MODE_SEEDS = { clasico: SEED, caratula: 0x636f_7665, cadena: 0x6361_6465 } as const;

export function albumForDay<T extends { id: string }>(albums: readonly T[], dateKey: string, seed: number = SEED): T {
  if (albums.length === 0) throw new Error("catálogo vacío");
  // Orden estable por id antes de barajar, para no depender del orden del JSON.
  const sorted = albums.slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const order = seededShuffle(sorted, seed);
  return order[mod(dayNumber(dateKey), order.length)]!;
}
