/**
 * fetch con límite de velocidad por servicio, reintentos y caché en disco.
 *
 * La caché (scripts/.cache) guarda cada respuesta JSON por URL: si el script se corta,
 * al relanzarlo retoma sin repetir consultas. Borrar la carpeta fuerza datos frescos.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

const CACHE_DIR = join(import.meta.dirname, "..", ".cache");

/** Garantiza al menos `intervalMs` entre el inicio de dos consultas al mismo servicio. */
export class RateLimiter {
  private next = 0;
  private readonly intervalMs: number;

  constructor(intervalMs: number) {
    this.intervalMs = intervalMs;
  }

  async wait(): Promise<void> {
    const now = Date.now();
    const at = Math.max(now, this.next);
    this.next = at + this.intervalMs;
    if (at > now) await sleep(at - now);
  }

  /** Tras un 429/503: frena a todos los que vengan detrás. */
  backoff(ms: number): void {
    this.next = Math.max(this.next, Date.now() + ms);
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function cachePath(ns: string, url: string, ext: string): string {
  const h = createHash("sha1").update(url).digest("hex");
  return join(CACHE_DIR, ns, h.slice(0, 2), `${h}${ext}`);
}

async function readCache(path: string): Promise<Buffer | null> {
  try {
    return await readFile(path);
  } catch {
    return null;
  }
}

async function writeCache(path: string, data: Buffer | string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, data);
}

export class HttpError extends Error {
  readonly status: number;
  constructor(status: number, url: string) {
    super(`HTTP ${status} en ${url}`);
    this.status = status;
  }
}

/** 404 se guarda en caché como null para no volver a preguntar. */
const NOT_FOUND = Buffer.from("null");

interface Service {
  ns: string;
  limiter: RateLimiter;
  headers: Record<string, string>;
}

async function fetchWithRetry(svc: Service, url: string): Promise<Response | null> {
  for (let attempt = 0; ; attempt++) {
    await svc.limiter.wait();
    let res: Response;
    try {
      res = await fetch(url, { headers: svc.headers, signal: AbortSignal.timeout(30_000) });
    } catch (err) {
      if (attempt >= 4) throw err;
      await sleep(2000 * 2 ** attempt);
      continue;
    }
    if (res.status === 404) return null;
    if (res.ok) return res;
    if ((res.status === 429 || res.status >= 500) && attempt < 6) {
      const retryAfter = Number(res.headers.get("retry-after"));
      const wait = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 5000 * 2 ** attempt;
      svc.limiter.backoff(wait);
      continue;
    }
    throw new HttpError(res.status, url);
  }
}

export async function getJson<T>(svc: Service, url: string): Promise<T | null> {
  const path = cachePath(svc.ns, url, ".json");
  const cached = await readCache(path);
  if (cached) return JSON.parse(cached.toString("utf8")) as T | null;
  const res = await fetchWithRetry(svc, url);
  if (!res) {
    await writeCache(path, NOT_FOUND);
    return null;
  }
  const text = await res.text();
  await writeCache(path, text);
  return JSON.parse(text) as T;
}

/** Igual que getJson, para binarios (carátulas). Un 404 se recuerda con un archivo vacío. */
export async function getBytes(svc: Service, url: string): Promise<Buffer | null> {
  const path = cachePath(svc.ns, url, ".bin");
  const cached = await readCache(path);
  if (cached) return cached.length > 0 ? cached : null;
  const res = await fetchWithRetry(svc, url);
  const buf = res ? Buffer.from(await res.arrayBuffer()) : Buffer.alloc(0);
  await writeCache(path, buf);
  return buf.length > 0 ? buf : null;
}

const UA = "musicdle/0.1 (juego personal sin fines de lucro)";

export function discogsService(key: string, secret: string): Service {
  return {
    ns: "discogs",
    // 60 req/min autenticado; un poco por debajo para no rozar el límite.
    limiter: new RateLimiter(1100),
    headers: { "User-Agent": UA, Authorization: `Discogs key=${key}, secret=${secret}` },
  };
}

export function musicbrainzService(): Service {
  return {
    ns: "musicbrainz",
    // MusicBrainz pide ≤ 1 req/s.
    limiter: new RateLimiter(1100),
    headers: { "User-Agent": UA, Accept: "application/json" },
  };
}

export function coverService(): Service {
  return { ns: "covers", limiter: new RateLimiter(250), headers: { "User-Agent": UA } };
}

export type { Service };
