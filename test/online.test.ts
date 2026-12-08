import { test } from "node:test";
import assert from "node:assert/strict";
import { compareCategory, displayValue } from "../src/logic/compare.ts";
import { discogsMasterId, type DiscogsParts, type Pool, pickFromPool } from "../src/logic/discogs.ts";
import { albumFromParts, escapeLucene, type MbReleaseGroup } from "../src/logic/mb.ts";
import { album } from "./helpers.ts";

test("dato faltante: rojo sin flecha y se muestra —", () => {
  const sinDuracion = album({ durationSec: 0, missing: ["duration"] });
  const cell = compareCategory("duration", sinDuracion, album());
  assert.deepEqual(cell, { category: "duration", verdict: "lejos", direction: null });
  assert.equal(displayValue("duration", sinDuracion), "—");
  // Las demás categorías del mismo disco se comparan normal.
  assert.equal(compareCategory("year", sinDuracion, album()).verdict, "correcto");
});

test("discogsMasterId lee el enlace al master entre las relaciones URL", () => {
  assert.equal(
    discogsMasterId([
      { url: { resource: "https://www.wikidata.org/wiki/Q1" } },
      { url: { resource: "https://www.discogs.com/master/7882" } },
    ]),
    7882,
  );
  // Un enlace a un release (no master) no sirve.
  assert.equal(discogsMasterId([{ url: { resource: "https://www.discogs.com/release/127622" } }]), null);
  assert.equal(discogsMasterId(undefined), null);
});

const pool: Pool = {
  generatedAt: "2026-12-08",
  perStyle: 2,
  entries: [
    { style: "Shoegaze", items: [{ id: 1, title: "a" }, { id: 2, title: "b" }] },
    { style: "Screamo", items: [{ id: 3, title: "c" }] },
  ],
};

test("pickFromPool: género al azar y disco al azar dentro de él", () => {
  assert.deepEqual(pickFromPool(pool, () => 0), { style: "Shoegaze", item: { id: 1, title: "a" } });
  assert.deepEqual(pickFromPool(pool, () => 0.99), { style: "Screamo", item: { id: 3, title: "c" } });
});

test("pickFromPool: salta los ya probados y devuelve null cuando no queda nada", () => {
  // Screamo agotado: solo queda Shoegaze, y dentro de él solo el 2.
  assert.deepEqual(pickFromPool(pool, () => 0.99, new Set([1, 3])), { style: "Shoegaze", item: { id: 2, title: "b" } });
  assert.equal(pickFromPool(pool, () => 0.5, new Set([1, 2, 3])), null);
});

const rg: MbReleaseGroup = {
  id: "rg-1",
  title: "Spiderland",
  "first-release-date": "1991-03-27",
  "artist-credit": [{ name: "Slint", artist: { id: "a", name: "Slint", country: "US" } }],
};

const discogs: DiscogsParts = {
  master: { id: 9, title: "Spiderland", main_release: 99, genres: ["Rock"], styles: ["Math Rock", "Post Rock"] },
  release: { community: { have: 9000, rating: { average: 4.567, count: 491 } } },
  versions: 49,
};

const fullParts = {
  rg,
  releases: [
    { id: "r1", date: "1991-03-27", status: "Official", "text-representation": { language: "eng" } },
    { id: "r2", date: "2014-04-15", status: "Official", "text-representation": { language: "eng" } },
  ],
  original: { media: [{ tracks: [{ length: 300_000 }, { length: 240_500 }] }] },
  cover: { hex: "#232424", url: "https://example.test/c.jpg" },
  discogs,
};

test("albumFromParts: MusicBrainz + Discogs da un disco completo como los del catálogo", () => {
  const a = albumFromParts(fullParts);
  assert.equal(a.year, 1991);
  assert.equal(a.artist, "Slint");
  assert.equal(a.country, "US");
  assert.equal(a.language, "en");
  assert.equal(a.tracks, 2);
  assert.equal(a.durationSec, 541);
  assert.deepEqual(a.genres, ["Rock"]);
  assert.deepEqual(a.styles, ["Math Rock", "Post Rock"]);
  assert.equal(a.reissues, 48);
  assert.equal(a.rating, 4.57);
  assert.equal(a.ratingCount, 491);
  assert.equal(a.discogsId, 9);
  assert.equal(a.missing, undefined);
});

test("albumFromParts: sin Discogs faltan género, reediciones, nota y votos", () => {
  const a = albumFromParts({ ...fullParts, discogs: null });
  assert.deepEqual(a.missing?.sort(), ["genre", "rating", "reissues", "votes"]);
});

test("albumFromParts: sin pistas, carátula ni año quedan como faltantes", () => {
  const a = albumFromParts({
    ...fullParts,
    rg: { ...rg, "first-release-date": "" },
    original: null,
    cover: null,
    discogs: { ...discogs, master: { ...discogs.master, year: 0 } },
  });
  assert.deepEqual(a.missing?.sort(), ["color", "duration", "tracks", "year"]);
});

test("albumFromParts: el año de Discogs sirve de respaldo", () => {
  const a = albumFromParts({ ...fullParts, rg: { ...rg, "first-release-date": "" }, discogs: { ...discogs, master: { ...discogs.master, year: 1991 } } });
  assert.equal(a.year, 1991);
});

test("escapeLucene neutraliza la sintaxis de búsqueda", () => {
  assert.equal(escapeLucene('AC/DC: "Back" (in) Black!'), 'AC\\/DC\\: \\"Back\\" \\(in\\) Black\\!');
  assert.equal(escapeLucene("sin cambios"), "sin cambios");
});
