/**
 * Discogs sin clave desde el navegador: masters, releases y versiones (la búsqueda sí exige clave,
 * por eso el modo aleatorio parte de public/pool.json). Límite: 25 consultas por minuto por IP,
 * en ventana móvil de 60 s; se reparte con una cola que nunca pasa de 24.
 */
import type { DgMaster, DgRelease, DiscogsParts } from "../logic/discogs.ts";

const DG = "https://api.discogs.com";
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 24;

const recent: number[] = [];
let queue: Promise<void> = Promise.resolve();

/** Reserva un turno respetando la ventana; las llamadas se encadenan en orden. */
function slot(): Promise<void> {
  const turn = queue.then(async () => {
    for (;;) {
      const now = Date.now();
      while (recent.length > 0 && now - recent[0]! > WINDOW_MS) recent.shift();
      if (recent.length < MAX_PER_WINDOW) {
        recent.push(now);
        return;
      }
      await new Promise((r) => setTimeout(r, WINDOW_MS - (now - recent[0]!) + 50));
    }
  });
  queue = turn;
  return turn;
}

const cache = new Map<string, unknown>();

async function dgJson<T>(path: string): Promise<T | null> {
  const url = `${DG}/${path}`;
  if (cache.has(url)) return cache.get(url) as T | null;
  for (let attempt = 0; attempt < 4; attempt++) {
    await slot();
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
    if (res.status === 429) {
      // Alguien más usó el cupo de esta IP: esperar a que se libere la ventana.
      await new Promise((r) => setTimeout(r, 15_000));
      continue;
    }
    throw new Error(`Discogs respondió ${res.status}`);
  }
  throw new Error("Discogs está limitando las consultas; espera un minuto");
}

interface DgVersions {
  pagination?: { items?: number };
}

/** Master + release principal + cantidad de versiones (3 consultas). null si el master no existe. */
export async function loadDiscogs(masterId: number): Promise<DiscogsParts | null> {
  const master = await dgJson<DgMaster>(`masters/${masterId}`);
  if (!master) return null;
  const [release, versions] = await Promise.all([
    dgJson<DgRelease>(`releases/${master.main_release}`),
    dgJson<DgVersions>(`masters/${masterId}/versions?per_page=1`),
  ]);
  return { master, release, versions: versions?.pagination?.items ?? null };
}
