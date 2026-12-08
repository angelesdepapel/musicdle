/**
 * Modo aleatorio:
 * 1. Un género al azar de public/pool.json (los 20 discos con más "want" en Discogs por género,
 *    precalculados con `npm run pool`, porque la búsqueda de Discogs exige clave).
 * 2. Uno de esos 20 discos al azar.
 * 3. Sus datos en vivo: MusicBrainz (por el enlace al master de Discogs) + Discogs sin clave.
 * 4. Si le falta algún dato (sin enlace a MusicBrainz, sin duración, sin carátula...), otro.
 */
import type { Album } from "../types.ts";
import { type Pool, pickFromPool } from "../logic/discogs.ts";
import { loadAlbum, releaseGroupForMaster } from "./musicbrainz.ts";

export const MAX_TRIES = 8;

let poolPromise: Promise<Pool> | null = null;

function loadPool(): Promise<Pool> {
  poolPromise ??= fetch(new URL("pool.json", document.baseURI)).then((res) => {
    if (!res.ok) throw new Error(`no se pudo cargar pool.json (${res.status})`);
    return res.json() as Promise<Pool>;
  });
  return poolPromise;
}

/** Un álbum completo y jugable, o error si tras MAX_TRIES no apareció ninguno. */
export async function randomAlbum(
  onProgress: (msg: string) => void,
  rand: () => number = Math.random,
): Promise<{ album: Album; style: string }> {
  const pool = await loadPool();
  const tried = new Set<number>();
  for (let i = 1; i <= MAX_TRIES; i++) {
    const pick = pickFromPool(pool, rand, tried);
    if (!pick) break;
    tried.add(pick.item.id);
    onProgress(`Buscando un disco al azar (intento ${i} de ${MAX_TRIES})…`);
    const rgId = await releaseGroupForMaster(pick.item.id);
    if (!rgId) continue;
    const album = await loadAlbum(rgId);
    if (!album.missing || album.missing.length === 0) return { album, style: pick.style };
  }
  throw new Error("No encontré un disco con todos los datos. Prueba de nuevo.");
}
