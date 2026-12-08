/**
 * Genera public/catalog.json a partir de Discogs y MusicBrainz.
 *
 *   npm run catalog                      # 3000 discos
 *   npm run catalog -- --target 50       # prueba chica
 *
 * 1. Semilla: búsquedas de Discogs por estilo ordenadas por "want" (scripts/catalog/seeds.ts),
 *    mezcladas por rondas con prioridad a los estilos de RYM.
 * 2. Por disco:
 *    - Discogs: géneros, estilos, versiones (→ reediciones), nota y cantidad de ratings.
 *    - MusicBrainz (por el enlace al master de Discogs): título, artista, año, idioma, país,
 *      canciones y duración de la edición original.
 *    - Cover Art Archive (o la imagen de Discogs): color predominante de la carátula.
 * 3. Todo pasa por una caché en scripts/.cache: si se corta, relanzar retoma donde iba.
 */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import type { Album, Catalog } from "../src/types.ts";
import { dominantColorOfJpeg } from "./catalog/cover.ts";
import {
  coverService,
  discogsService,
  getBytes,
  getJson,
  musicbrainzService,
} from "./catalog/http.ts";
import {
  type MbRelease,
  parseDuration,
  pickLanguage,
  pickOriginalRelease,
  quantiles,
  totalSeconds,
} from "./catalog/pick.ts";
import { roundRobin, type Seed, SEEDS, seedLabel } from "./catalog/seeds.ts";

// ---------- argumentos y credenciales ----------

const { values: args } = parseArgs({
  options: {
    target: { type: "string", default: "3000" },
    // Candidatos extra para compensar los que se descartan (sin MusicBrainz, sin duración...).
    extra: { type: "string", default: "0.25" },
    concurrency: { type: "string", default: "4" },
    out: { type: "string", default: join(import.meta.dirname, "..", "public", "catalog.json") },
  },
});

const TARGET = Number(args.target);
const CANDIDATES = Math.ceil(TARGET * (1 + Number(args.extra)));
const CONCURRENCY = Number(args.concurrency);

const { DISCOGS_KEY, DISCOGS_SECRET } = process.env;
if (!DISCOGS_KEY || !DISCOGS_SECRET) {
  console.error("Faltan DISCOGS_KEY y/o DISCOGS_SECRET en .env (ver .env.example)");
  process.exit(1);
}

const discogs = discogsService(DISCOGS_KEY, DISCOGS_SECRET);
const mb = musicbrainzService();
const covers = coverService();

const DG = "https://api.discogs.com";
const MB = "https://musicbrainz.org/ws/2";

// ---------- tipos mínimos de las respuestas ----------

interface DgSearchResult {
  id: number;
  title: string;
  format?: string[];
  cover_image?: string;
}
interface DgSearch {
  pagination: { page: number; pages: number };
  results: DgSearchResult[];
}
interface DgMaster {
  id: number;
  title: string;
  year?: number;
  main_release: number;
  genres?: string[];
  styles?: string[];
  artists?: { name: string }[];
  tracklist?: { type_?: string; duration?: string }[];
}
interface DgVersions {
  pagination: { items: number };
}
interface DgRelease {
  community?: { rating?: { average: number; count: number } };
}
interface MbUrl {
  relations?: { "target-type": string; release_group?: { id: string } }[];
}
interface MbArtistCredit {
  name: string;
  joinphrase?: string;
  artist: { id: string; name: string; country?: string | null };
}
interface MbReleaseFull extends MbRelease {
  "artist-credit"?: MbArtistCredit[];
  "release-group"?: { id: string; title: string; "first-release-date"?: string; "primary-type"?: string };
  media?: { "track-count"?: number; format?: string | null; tracks?: { length?: number | null }[] }[];
}
interface MbBrowse {
  "release-count": number;
  releases: MbReleaseFull[];
}
interface MbArtist {
  country?: string | null;
  area?: { "iso-3166-1-codes"?: string[] } | null;
}

// ---------- semilla ----------

function searchUrl(seed: Seed, page: number): string {
  const p = new URLSearchParams({
    type: "master",
    format: "Album",
    sort: "want",
    sort_order: "desc",
    per_page: "100",
    page: String(page),
  });
  if (seed.style) p.set("style", seed.style);
  if (seed.genre) p.set("genre", seed.genre);
  return `${DG}/database/search?${p}`;
}

/** Descarta recopilaciones, "Various" y cosas que no son discos de estudio de un artista. */
function acceptable(r: DgSearchResult): boolean {
  const fmt = (r.format ?? []).map((f) => f.toLowerCase());
  if (fmt.includes("compilation") || fmt.includes("mixed")) return false;
  if (/^various\b/i.test(r.title)) return false;
  return true;
}

function makeCursor(seed: Seed) {
  let page = 0;
  let pages = Infinity;
  let buffer: DgSearchResult[] = [];
  return async (): Promise<DgSearchResult | null> => {
    while (buffer.length === 0) {
      if (page >= pages) return null;
      page++;
      const res = await getJson<DgSearch>(discogs, searchUrl(seed, page));
      if (!res) return null;
      pages = res.pagination.pages;
      buffer = res.results.filter(acceptable);
    }
    return buffer.shift()!;
  };
}

// ---------- un disco ----------

type Drop =
  | "sin master"
  | "sin MusicBrainz"
  | "sin ediciones"
  | "sin duración"
  | "sin año"
  | "sin carátula"
  | "repetido";

class Dropped extends Error {
  readonly reason: Drop;
  constructor(reason: Drop) {
    super(reason);
    this.reason = reason;
  }
}

function cleanDiscogsName(s: string): string {
  return s.replace(/\s*\(\d+\)$/, "").replace(/\*$/, "").trim();
}

async function findReleaseGroup(master: DgMaster): Promise<string | null> {
  const resource = `https://www.discogs.com/master/${master.id}`;
  const url = await getJson<MbUrl>(mb, `${MB}/url?resource=${encodeURIComponent(resource)}&inc=release-group-rels`);
  const rel = url?.relations?.find((r) => r["target-type"] === "release_group");
  return rel?.release_group?.id ?? null;
}

async function artistCountry(credit: MbArtistCredit | undefined): Promise<string | null> {
  if (!credit) return null;
  if (credit.artist.country) return credit.artist.country;
  const a = await getJson<MbArtist>(mb, `${MB}/artist/${credit.artist.id}`);
  return a?.country ?? a?.area?.["iso-3166-1-codes"]?.[0] ?? null;
}

async function coverColor(rgId: string, discogsImage: string | undefined): Promise<{ hex: string; url: string } | null> {
  const caa = `https://coverartarchive.org/release-group/${rgId}/front-250`;
  const bytes = await getBytes(covers, caa);
  const hex = bytes && dominantColorOfJpeg(bytes);
  if (hex) return { hex, url: caa };
  if (discogsImage && !discogsImage.endsWith("spacer.gif")) {
    const b2 = await getBytes(covers, discogsImage);
    const h2 = b2 && dominantColorOfJpeg(b2);
    if (h2) return { hex: h2, url: discogsImage };
  }
  return null;
}

async function buildAlbum(c: DgSearchResult): Promise<Album> {
  const master = await getJson<DgMaster>(discogs, `${DG}/masters/${c.id}`);
  if (!master) throw new Dropped("sin master");

  const rgId = await findReleaseGroup(master);
  if (!rgId) throw new Dropped("sin MusicBrainz");

  const browse = await getJson<MbBrowse>(
    mb,
    `${MB}/release?release-group=${rgId}&inc=media+artist-credits+release-groups&limit=100`,
  );
  const releases = browse?.releases ?? [];
  const original = pickOriginalRelease(releases) as MbReleaseFull | null;
  if (!original) throw new Dropped("sin ediciones");

  const full = await getJson<MbReleaseFull>(mb, `${MB}/release/${original.id}?inc=recordings`);
  const mbLengths = (full?.media ?? []).flatMap((m) => (m.tracks ?? []).map((t) => (t.length ? t.length / 1000 : null)));
  let durationSec = totalSeconds(mbLengths);
  let tracks = mbLengths.length;
  if (durationSec === null) {
    // Respaldo: el tracklist del master de Discogs.
    const dgTracks = (master.tracklist ?? []).filter((t) => (t.type_ ?? "track") === "track");
    const dgSec = totalSeconds(dgTracks.map((t) => parseDuration(t.duration)));
    if (dgSec !== null) {
      durationSec = dgSec;
      tracks = dgTracks.length;
    }
  }
  if (durationSec === null || tracks === 0) throw new Dropped("sin duración");

  const rg = original["release-group"];
  const year = Number((rg?.["first-release-date"] ?? "").slice(0, 4)) || master.year || 0;
  if (!year) throw new Dropped("sin año");

  const credits = original["artist-credit"] ?? [];
  const artist = credits.length > 0
    ? credits.map((a) => a.name + (a.joinphrase ?? "")).join("").trim()
    : cleanDiscogsName(master.artists?.[0]?.name ?? "?");

  const [versions, mainRelease, country, cover] = await Promise.all([
    getJson<DgVersions>(discogs, `${DG}/masters/${master.id}/versions?per_page=1`),
    getJson<DgRelease>(discogs, `${DG}/releases/${master.main_release}`),
    artistCountry(credits[0]),
    coverColor(rgId, c.cover_image),
  ]);
  if (!cover) throw new Dropped("sin carátula");

  const rating = mainRelease?.community?.rating;
  return {
    id: rgId,
    title: rg?.title ?? master.title,
    artist,
    year,
    language: pickLanguage(releases),
    genres: master.genres ?? [],
    styles: master.styles ?? [],
    country,
    reissues: Math.max(0, (versions?.pagination.items ?? 1) - 1),
    tracks,
    durationSec,
    rating: rating ? Math.round(rating.average * 100) / 100 : 0,
    ratingCount: rating?.count ?? 0,
    coverColor: cover.hex,
    coverUrl: cover.url,
    discogsId: master.id,
  };
}

// ---------- principal ----------

async function main(): Promise<void> {
  console.error(`Semillas: ${SEEDS.length} estilos · objetivo ${TARGET} discos · ${CANDIDATES} candidatos`);

  const cursors = SEEDS.map(makeCursor);
  const candidates = await roundRobin(SEEDS, (i) => cursors[i]!(), CANDIDATES);
  console.error(`Candidatos: ${candidates.length}`);

  const albums: Album[] = [];
  const byId = new Set<string>();
  const drops = new Map<string, number>();
  let done = 0;
  let nextIdx = 0;
  const started = Date.now();

  async function worker(): Promise<void> {
    while (albums.length < TARGET) {
      const i = nextIdx++;
      const c = candidates[i];
      if (!c) return;
      try {
        const a = await buildAlbum(c);
        if (byId.has(a.id)) throw new Dropped("repetido");
        if (albums.length < TARGET) {
          byId.add(a.id);
          albums.push(a);
        }
      } catch (err) {
        const reason = err instanceof Dropped ? err.reason : `error: ${(err as Error).message}`;
        drops.set(reason, (drops.get(reason) ?? 0) + 1);
        if (!(err instanceof Dropped)) console.error(`  ✖ ${c.title}: ${(err as Error).message}`);
      }
      done++;
      if (done % 25 === 0) {
        const perAlbum = (Date.now() - started) / done;
        const left = Math.max(0, Math.min(candidates.length - done, (TARGET - albums.length) * (done / Math.max(1, albums.length))));
        console.error(
          `  ${done}/${candidates.length} revisados · ${albums.length} aceptados · ~${Math.round((left * perAlbum) / 60000)} min restantes`,
        );
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  albums.sort((a, b) => (a.id < b.id ? -1 : 1));
  const catalog: Catalog = { generatedAt: new Date().toISOString(), albums };
  await writeFile(args.out, JSON.stringify(catalog) + "\n");

  console.error(`\nListo: ${albums.length} discos → ${args.out}`);
  console.error("Descartados:", Object.fromEntries(drops));
  const q = (f: (a: Album) => number, parts = 6) => quantiles(albums.map(f), parts).join(", ");
  console.error("\nCuantiles sugeridos para src/logic/buckets.ts (6 rangos parejos):");
  console.error(`  canciones: ${q((a) => a.tracks)}`);
  console.error(`  duración (min): ${q((a) => Math.round(a.durationSec / 60))}`);
  console.error(`  nota: ${q((a) => a.rating)}`);
  console.error(`  votos: ${q((a) => a.ratingCount)}`);
  console.error(`  reediciones (4): ${q((a) => a.reissues, 4)}`);
  const perSeed = SEEDS.map((s) => [seedLabel(s), albums.filter((a) => s.style ? a.styles.includes(s.style) : a.genres.includes(s.genre!)).length] as const);
  console.error("\nDiscos por estilo (un disco puede contar en varios):");
  console.error(perSeed.map(([l, n]) => `  ${l}: ${n}`).join("\n"));
}

await main();
