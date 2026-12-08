/**
 * Cliente de MusicBrainz y Cover Art Archive para el navegador (modo aleatorio).
 * Sin claves: ambos servicios son abiertos y permiten CORS.
 * MusicBrainz pide ≤ 1 consulta por segundo por IP: todas pasan por una sola cola.
 */
import type { Album } from "../types.ts";
import { dominantColor } from "../logic/dominant.ts";
import { loadDiscogs } from "./discogs.ts";
import { discogsMasterId } from "../logic/discogs.ts";
import {
  albumFromParts,
  creditName,
  escapeLucene,
  type MbRelease,
  type MbReleaseGroup,
  type MbTracklist,
  pickOriginalRelease,
} from "../logic/mb.ts";

const MB = "https://musicbrainz.org/ws/2";
const INTERVAL_MS = 1100;

let nextSlot = 0;
async function slot(): Promise<void> {
  const now = Date.now();
  const at = Math.max(now, nextSlot);
  nextSlot = at + INTERVAL_MS;
  if (at > now) await new Promise((r) => setTimeout(r, at - now));
}

const cache = new Map<string, unknown>();

export class Cancelled extends Error {}

/**
 * GET JSON a MusicBrainz con cola y reintentos ante 503 (límite superado).
 * `isStale` permite abandonar una consulta que ya no interesa (p. ej. el usuario siguió escribiendo).
 */
async function mbJson<T>(path: string, isStale?: () => boolean): Promise<T | null> {
  const url = `${MB}/${path}${path.includes("?") ? "&" : "?"}fmt=json`;
  if (cache.has(url)) return cache.get(url) as T | null;
  for (let attempt = 0; attempt < 5; attempt++) {
    await slot();
    if (isStale?.()) throw new Cancelled();
    const res = await fetch(url);
    if (res.status === 404) {
      cache.set(url, null);
      return null;
    }
    if (res.ok) {
      const j = (await res.json()) as T;
      cache.set(url, j);
      return j;
    }
    if (res.status === 503 || res.status === 429) {
      nextSlot = Date.now() + 2000 * (attempt + 1);
      continue;
    }
    throw new Error(`MusicBrainz respondió ${res.status}`);
  }
  throw new Error("MusicBrainz está saturado, intenta en un rato");
}

export interface SearchHit extends MbReleaseGroup {
  count?: number;
}

interface SearchResponse {
  count: number;
  "release-groups": SearchHit[];
}

/** Búsqueda Lucene de release groups (álbumes). */
export async function searchReleaseGroups(
  query: string,
  limit: number,
  offset = 0,
  isStale?: () => boolean,
): Promise<{ count: number; hits: SearchHit[] }> {
  const q = encodeURIComponent(query);
  const r = await mbJson<SearchResponse>(`release-group?query=${q}&limit=${limit}&offset=${offset}`, isStale);
  return { count: r?.count ?? 0, hits: r?.["release-groups"] ?? [] };
}

export interface Suggestion {
  id: string;
  title: string;
  artist: string;
  detail: string;
}

/** Autocompletado de intentos: título o artista, solo álbumes. */
export async function suggestAlbums(text: string, isStale: () => boolean): Promise<Suggestion[]> {
  const words = text.trim().split(/\s+/).filter(Boolean).map(escapeLucene).join(" ");
  if (!words) return [];
  const query = `(releasegroup:(${words}) OR artist:(${words})) AND primarytype:album`;
  const { hits } = await searchReleaseGroups(query, 8, 0, isStale);
  return hits.map((h) => ({
    id: h.id,
    title: h.title,
    artist: creditName(h["artist-credit"]),
    detail: [(h["first-release-date"] ?? "").slice(0, 4), ...(h["secondary-types"] ?? [])].filter(Boolean).join(" · "),
  }));
}

function caaUrl(rgId: string): string {
  return `https://coverartarchive.org/release-group/${rgId}/front-250`;
}

/** Color predominante leyendo la carátula con un canvas (CAA permite CORS). */
async function coverColor(rgId: string): Promise<{ hex: string; url: string } | null> {
  const url = caaUrl(rgId);
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = url;
  try {
    await img.decode();
  } catch {
    return null; // sin carátula
  }
  const size = 100;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, size, size);
  try {
    return { hex: dominantColor(ctx.getImageData(0, 0, size, size).data, 1), url };
  } catch {
    return null;
  }
}

interface BrowseResponse {
  releases: MbRelease[];
}

/**
 * Trae todo lo de un álbum: 3 consultas a MusicBrainz, la carátula y, si tiene enlace,
 * 3 consultas a Discogs (en paralelo, son servicios distintos).
 */
export async function loadAlbum(rgId: string): Promise<Album> {
  const rg = await mbJson<MbReleaseGroup>(`release-group/${rgId}?inc=artist-credits+url-rels`);
  if (!rg) throw new Error("ese disco ya no existe en MusicBrainz");
  const masterId = discogsMasterId(rg.relations);
  const discogsP = masterId ? loadDiscogs(masterId).catch(() => null) : Promise.resolve(null);
  const browse = await mbJson<BrowseResponse>(`release?release-group=${rgId}&inc=media&limit=100`);
  const releases = browse?.releases ?? [];
  const pick = pickOriginalRelease(releases);
  const [original, cover] = await Promise.all([
    pick ? mbJson<MbTracklist>(`release/${pick.id}?inc=recordings`) : Promise.resolve(null),
    coverColor(rgId),
  ]);
  return albumFromParts({ rg, releases, original, cover, discogs: await discogsP });
}

interface MbUrl {
  relations?: { "target-type"?: string; release_group?: { id: string } }[];
}

/** Release group de MusicBrainz enlazado a un master de Discogs; null si no hay enlace. */
export async function releaseGroupForMaster(masterId: number): Promise<string | null> {
  const resource = encodeURIComponent(`https://www.discogs.com/master/${masterId}`);
  const u = await mbJson<MbUrl>(`url?resource=${resource}&inc=release-group-rels`);
  return u?.relations?.find((r) => r["target-type"] === "release_group")?.release_group?.id ?? null;
}
