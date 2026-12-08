/**
 * Genera public/pool.json: los 20 discos más populares ("want" en Discogs) de cada género de
 * scripts/catalog/seeds.ts. Lo usa el modo aleatorio, que en el navegador no puede buscar en
 * Discogs (la búsqueda exige clave y el sitio es estático).
 *
 *   npm run pool
 *
 * Reusa la caché del catálogo: si ya se corrió `npm run catalog`, no hace consultas nuevas.
 */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Pool, PoolEntry } from "../src/logic/discogs.ts";
import { discogsService, getJson } from "./catalog/http.ts";
import { acceptable, type DgSearch, searchUrl } from "./catalog/search.ts";
import { SEEDS, seedLabel } from "./catalog/seeds.ts";

const PER_STYLE = 20;

const { DISCOGS_KEY, DISCOGS_SECRET } = process.env;
if (!DISCOGS_KEY || !DISCOGS_SECRET) {
  console.error("Faltan DISCOGS_KEY y/o DISCOGS_SECRET en .env (ver .env.example)");
  process.exit(1);
}
const discogs = discogsService(DISCOGS_KEY, DISCOGS_SECRET);

const entries: PoolEntry[] = [];
for (const seed of SEEDS) {
  const res = await getJson<DgSearch>(discogs, searchUrl(seed, 1));
  const items = (res?.results ?? [])
    .filter(acceptable)
    .slice(0, PER_STYLE)
    .map((r) => ({ id: r.id, title: r.title }));
  if (items.length > 0) entries.push({ style: seedLabel(seed), items });
}

const pool: Pool = { generatedAt: new Date().toISOString(), perStyle: PER_STYLE, entries };
const out = join(import.meta.dirname, "..", "public", "pool.json");
await writeFile(out, JSON.stringify(pool) + "\n");
const unique = new Set(entries.flatMap((e) => e.items.map((i) => i.id))).size;
console.error(`pool.json: ${entries.length} géneros, ${unique} discos distintos → ${out}`);
