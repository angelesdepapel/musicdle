/**
 * Genera public/catalog.json a partir de Discogs y MusicBrainz.
 *
 *   npm run catalog                      # 3000 discos
 *   npm run catalog -- --target 50       # prueba chica
 *
 * 1. Semilla: búsquedas de Discogs por estilo ordenadas por "want" (scripts/catalog/seeds.ts),
 *    mezcladas por rondas con prioridad a los estilos de RYM.
 * 2. Por disco:
 *    - Discogs: géneros, estilos, versiones (→ reediciones especiales por año), nota y coleccionistas.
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
  luceneQuote,
  matchReleaseGroup,
  type MbRelease,
  type MbRgHit,
  parseDuration,
  pickLanguage,
  pickOriginalRelease,
  quantiles,
  totalSeconds,
} from "../src/logic/mb.ts";
import { roundRobin, type Seed, SEEDS, seedLabel } from "./catalog/seeds.ts";
import { acceptable, DG, type DgSearch, type DgSearchResult, searchUrl } from "./catalog/search.ts";
import { type DgVersion, mostCollectedVersion, specialEditions } from "./catalog/versions.ts";

// ---------- argumentos y credenciales ----------

const { values: args } = parseArgs({
  options: {
    target: { type: "string", default: "3000" },
    // Candidatos extra para compensar los que se descartan (sin MusicBrainz, sin duración...).
    extra: { type: "string", default: "0.25" },
    concurrency: { type: "string", default: "4" },
    // Solo arma la lista de candidatos y muestra la variedad (sin bajar datos de cada disco).
    "dry-run": { type: "boolean", default: false },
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

const MB = "https://musicbrainz.org/ws/2";

// ---------- tipos mínimos de las respuestas ----------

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
  pagination: { items: number; pages: number };
  versions?: DgVersion[];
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

type Candidate = DgSearchResult & { seed: number };

function makeCursor(seed: Seed, seedIdx: number) {
  let page = 0;
  let pages = Infinity;
  let buffer: DgSearchResult[] = [];
  return async (): Promise<Candidate | null> => {
    while (buffer.length === 0) {
      if (page >= pages) return null;
      page++;
      const res = await getJson<DgSearch>(discogs, searchUrl(seed, page));
      if (!res) return null;
      pages = res.pagination.pages;
      buffer = res.results.filter(acceptable);
    }
    return { ...buffer.shift()!, seed: seedIdx };
  };
}

// ---------- un disco ----------

/** Países de Discogs usados en las semillas → ISO 3166 (como los da MusicBrainz). */
const COUNTRY_CODES: Record<string, string> = {
  Chile: "CL",
  Argentina: "AR",
  Mexico: "MX",
  Spain: "ES",
  Brazil: "BR",
  Peru: "PE",
  Uruguay: "UY",
  Colombia: "CO",
};

type Drop =
  | "sin master"
  | "sin MusicBrainz"
  | "sin ediciones"
  | "sin duración"
  | "sin año"
  | "sin carátula"
  | "sin nota"
  | "artista de otro país"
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
  if (rel?.release_group?.id) return rel.release_group.id;
  // Sin enlace (pasa mucho con discos chilenos y latinos): buscar por título y artista, y
  // aceptar solo una coincidencia exacta de ambos.
  const title = master.title;
  const artist = cleanDiscogsName(master.artists?.[0]?.name ?? "");
  if (!title || !artist) return null;
  const query = `releasegroup:${luceneQuote(title)} AND artist:${luceneQuote(artist)}`;
  const res = await getJson<{ "release-groups"?: MbRgHit[] }>(
    mb,
    `${MB}/release-group?query=${encodeURIComponent(query)}&limit=10`,
  );
  return matchReleaseGroup(res?.["release-groups"] ?? [], title, artist);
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

/** Todas las versiones de un master (de a 100 por página). */
async function allVersions(masterId: number): Promise<DgVersion[] | null> {
  const url = (page: number) => `${DG}/masters/${masterId}/versions?per_page=100${page > 1 ? `&page=${page}` : ""}`;
  const first = await getJson<DgVersions>(discogs, url(1));
  if (!first) return null;
  const out = [...(first.versions ?? [])];
  for (let page = 2; page <= first.pagination.pages; page++) {
    out.push(...((await getJson<DgVersions>(discogs, url(page)))?.versions ?? []));
  }
  return out;
}

async function buildAlbum(c: Candidate): Promise<Album> {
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

  const [versions, country, cover] = await Promise.all([
    allVersions(master.id),
    artistCountry(credits[0]),
    coverColor(rgId, c.cover_image),
  ]);
  // Las búsquedas por país filtran por país de la edición: una edición chilena de los Beatles
  // no es música chilena. Se exige que el artista sea de ese país.
  const wanted = SEEDS[c.seed]!.country;
  if (wanted && country !== COUNTRY_CODES[wanted]) throw new Dropped("artista de otro país");
  if (!cover) throw new Dropped("sin carátula");

  // Nota: de la edición que más gente tiene (suele juntar más votos); si no tiene, la principal.
  const ratingOf = async (releaseId: number) =>
    (await getJson<DgRelease>(discogs, `${DG}/releases/${releaseId}`))?.community?.rating;
  const top = mostCollectedVersion(versions ?? []);
  let rating = top !== null ? await ratingOf(top) : undefined;
  if (!rating?.count && top !== master.main_release) rating = await ratingOf(master.main_release);
  if (!rating?.count) throw new Dropped("sin nota");

  return {
    id: rgId,
    title: rg?.title ?? master.title,
    artist,
    year,
    language: pickLanguage(releases),
    genres: master.genres ?? [],
    styles: master.styles ?? [],
    country,
    reissues: specialEditions(versions ?? []),
    tracks,
    durationSec,
    rating: Math.round(rating.average * 100) / 100,
    collectors: c.community?.have ?? 0,
    coverColor: cover.hex,
    coverUrl: cover.url,
    discogsId: master.id,
  };
}

// ---------- principal ----------

async function main(): Promise<void> {
  console.error(`Semillas: ${SEEDS.length} estilos · objetivo ${TARGET} discos · ${CANDIDATES} candidatos`);

  const cursors = SEEDS.map((s, i) => makeCursor(s, i));
  const candidates = await roundRobin(SEEDS, (i) => cursors[i]!(), CANDIDATES);
  console.error(`Candidatos: ${candidates.length}`);

  if (args["dry-run"]) {
    const perFamily = new Map<string, number>();
    const perSeed = new Map<number, number>();
    for (const c of candidates) {
      const f = SEEDS[c.seed]!.family;
      perFamily.set(f, (perFamily.get(f) ?? 0) + 1);
      perSeed.set(c.seed, (perSeed.get(c.seed) ?? 0) + 1);
    }
    console.error("\nCandidatos por familia:");
    for (const [f, n] of [...perFamily].sort((a, b) => b[1] - a[1])) console.error(`  ${f}: ${n}`);
    const lines = SEEDS.map((s, i) => `${s.family}\t${seedLabel(s)}\t${s.weight.toFixed(2)}\t${perSeed.get(i) ?? 0}`);
    const list = candidates.map((c) => `${SEEDS[c.seed]!.family}\t${seedLabel(SEEDS[c.seed]!)}\t${c.title}`);
    await writeFile(args.out.replace(/\.json$/, "") + "-semillas.tsv", lines.join("\n") + "\n");
    await writeFile(args.out.replace(/\.json$/, "") + "-candidatos.tsv", list.join("\n") + "\n");
    console.error(`\nDetalle en ${args.out.replace(/\.json$/, "")}-{semillas,candidatos}.tsv`);
    return;
  }

  const albums: Album[] = [];
  const byId = new Set<string>();
  const drops = new Map<string, number>();
  const dropsByFamily = new Map<string, Map<string, number>>();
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
        const fam = SEEDS[c.seed]!.family;
        const fd = dropsByFamily.get(fam) ?? new Map<string, number>();
        fd.set(reason, (fd.get(reason) ?? 0) + 1);
        dropsByFamily.set(fam, fd);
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
  console.error("\nDescartados por familia:");
  for (const [f, fd] of dropsByFamily) {
    console.error(`  ${f}: ${[...fd].map(([r, n]) => `${r} ${n}`).join(" · ")}`);
  }
  const q = (f: (a: Album) => number, parts = 6) => quantiles(albums.map(f), parts).join(", ");
  console.error("\nCuantiles sugeridos para src/logic/buckets.ts (6 rangos parejos):");
  console.error(`  canciones: ${q((a) => a.tracks)}`);
  console.error(`  duración (min): ${q((a) => Math.round(a.durationSec / 60))}`);
  console.error(`  nota: ${q((a) => a.rating)}`);
  console.error(`  coleccionistas: ${q((a) => a.collectors)}`);
  const re = new Map<number, number>();
  for (const a of albums) re.set(Math.min(a.reissues, 10), (re.get(Math.min(a.reissues, 10)) ?? 0) + 1);
  console.error(`  reediciones especiales (cantidad: discos): ${[...re].sort((x, y) => x[0] - y[0]).map(([k, n]) => `${k === 10 ? "10+" : k}: ${n}`).join(", ")}`);
  // De qué semilla salió cada disco aceptado.
  const seedOf = new Map(candidates.map((c) => [c.id, c.seed]));
  const perSeed = new Map<number, number>();
  for (const a of albums) {
    const s = a.discogsId !== undefined ? seedOf.get(a.discogsId) : undefined;
    if (s !== undefined) perSeed.set(s, (perSeed.get(s) ?? 0) + 1);
  }
  console.error("\nDiscos aceptados por semilla:");
  console.error(SEEDS.map((s, i) => `  ${seedLabel(s)}: ${perSeed.get(i) ?? 0}`).join("\n"));
}

await main();
