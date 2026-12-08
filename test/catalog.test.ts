import { test } from "node:test";
import assert from "node:assert/strict";
import { dominantColor, toHex } from "../src/logic/dominant.ts";
import {
  luceneQuote,
  matchReleaseGroup,
  type MbRelease,
  parseDuration,
  pickLanguage,
  pickOriginalRelease,
  quantiles,
  totalSeconds,
} from "../src/logic/mb.ts";
import { familySeeds, roundRobin } from "../scripts/catalog/seeds.ts";
import { colorFamily } from "../src/logic/color.ts";

const rel = (id: string, date: string | undefined, tracks: number, extra: Partial<MbRelease> = {}): MbRelease => ({
  id,
  date,
  status: "Official",
  media: [{ "track-count": tracks }],
  ...extra,
});

test("edición original: la cantidad de canciones más común, y dentro de ella la más antigua", () => {
  const releases = [
    rel("jp-bonus", "2001-08-29", 15), // edición japonesa con bonus, sale antes
    rel("us", "2001-09-11", 13),
    rel("eu", "2001-09-11", 13),
    rel("uk", "2001-09-10", 13),
    rel("deluxe", "2021-01-01", 26),
  ];
  assert.equal(pickOriginalRelease(releases)?.id, "uk");
});

test("edición original: las reediciones con bonus no ganan aunque sean mayoría", () => {
  const releases = [
    rel("original-uk", "1982-11-01", 10),
    rel("original-us", "1982-12-01", 10),
    rel("re-1", "2002-01-01", 20),
    rel("re-2", "2009-01-01", 20),
    rel("re-3", "2015-01-01", 20),
    rel("re-4", "2022-01-01", 10),
  ];
  assert.equal(pickOriginalRelease(releases)?.id, "original-uk");
});

test("edición original: ignora no oficiales y sin fecha si hay oficiales", () => {
  const releases = [
    rel("bootleg", "1990-01-01", 10, { status: "Bootleg" }),
    rel("promo", "1990-01-01", 10, { status: "Promotion" }),
    rel("nodate", undefined, 10),
    rel("oficial", "1991-11-04", 11),
  ];
  assert.equal(pickOriginalRelease(releases)?.id, "oficial");
});

test("edición original: suma canciones de varios discos y devuelve null si no hay nada", () => {
  const doble = rel("doble", "1979-11-30", 0, { media: [{ "track-count": 13 }, { "track-count": 13 }] });
  assert.equal(pickOriginalRelease([doble])?.id, "doble");
  assert.equal(pickOriginalRelease([]), null);
});

test("idioma: el más común, convertido a BCP 47; instrumental → null", () => {
  const lang = (l: string | null) => rel("x", "2000", 1, { "text-representation": { language: l } });
  assert.equal(pickLanguage([lang("eng"), lang("eng"), lang("jpn")]), "en");
  assert.equal(pickLanguage([lang("spa")]), "es");
  assert.equal(pickLanguage([lang("zxx")]), null);
  assert.equal(pickLanguage([lang("mul")]), "mul");
  assert.equal(pickLanguage([lang(null)]), null);
});

test("duraciones de Discogs y suma", () => {
  assert.equal(parseDuration("4:17"), 257);
  assert.equal(parseDuration("1:02:03"), 3723);
  assert.equal(parseDuration(""), null);
  assert.equal(parseDuration("?"), null);
  assert.equal(totalSeconds([257, 158.4]), 415);
  assert.equal(totalSeconds([257, null]), null);
  assert.equal(totalSeconds([]), null);
});

test("cuantiles", () => {
  assert.deepEqual(quantiles([1, 2, 3, 4, 5, 6, 7, 8], 4), [3, 5, 7]);
  assert.deepEqual(quantiles([], 4), []);
});

test("roundRobin: reparte por peso, no repite y se detiene en el objetivo", async () => {
  const seeds = [{ weight: 3 }, { weight: 1 }];
  const lists = [
    [1, 2, 3, 4, 5, 6, 7],
    [3, 10, 11, 12],
  ];
  const pos = [0, 0];
  const next = async (i: number) => {
    const v = lists[i]![pos[i]!++];
    return v === undefined ? null : { id: v };
  };
  const out = await roundRobin(seeds, next, 6);
  // Ronda 1: A da 1,2,3; B da 3 (repetido, se salta) y 10. Ronda 2: A da 4,5 → objetivo.
  assert.deepEqual(out.map((x) => x.id), [1, 2, 3, 10, 4, 5]);
});

test("roundRobin: termina si todas las listas se agotan", async () => {
  const out = await roundRobin([{ weight: 2 }], async () => null, 10);
  assert.deepEqual(out, []);
});

function image(pixels: [number, number, number, number][]): Uint8Array {
  const data = new Uint8Array(pixels.reduce((n, [, , , count]) => n + count, 0) * 4);
  let o = 0;
  for (const [r, g, b, count] of pixels) {
    for (let k = 0; k < count; k++) {
      data.set([r, g, b, 255], o);
      o += 4;
    }
  }
  return data;
}

test("color predominante: gana la familia con más píxeles aunque esté repartida en tonos", () => {
  // 40% negro exacto, 60% azules en tres tonos distintos (20% cada uno).
  const img = image([
    [0, 0, 0, 400],
    [30, 60, 200, 200],
    [20, 40, 160, 200],
    [40, 80, 220, 200],
  ]);
  const hex = dominantColor(img, 1);
  assert.equal(colorFamily(hex), "azul");
});

test("color predominante: imagen de un solo color devuelve ese color", () => {
  assert.equal(dominantColor(image([[255, 0, 51, 100]]), 1), "#ff0033");
  assert.equal(toHex({ r: 0, g: 15.6, b: 255 }), "#0010ff");
});

test("edición más coleccionada; null sin versiones", async () => {
  const { mostCollectedVersion } = await import("../scripts/catalog/versions.ts");
  const v = (id: number, n?: number) => ({ id, stats: n === undefined ? undefined : { community: { in_collection: n } } });
  assert.equal(mostCollectedVersion([v(1, 50), v(2, 10327), v(3), v(4, 6310)]), 2);
  assert.equal(mostCollectedVersion([v(7)]), 7);
  assert.equal(mostCollectedVersion([]), null);
});

test("roundRobin: pesos fraccionarios aportan cada varias rondas", async () => {
  // A: 1 por ronda; B: 0,5 por ronda → B aporta en las rondas 2 y 4.
  const lists = [[1, 2, 3, 4], [100, 101, 102]];
  const pos = [0, 0];
  const next = async (i: number) => {
    const v = lists[i]![pos[i]!++];
    return v === undefined ? null : { id: v };
  };
  const out = await roundRobin([{ weight: 1 }, { weight: 0.5 }], next, 6);
  assert.deepEqual(out.map((x) => x.id), [1, 2, 100, 3, 4, 101]);
});

test("familySeeds: cuota por familia, destacados x3, en 'poco' solo destacados, 'nada' fuera", () => {
  const seeds = familySeeds([
    { name: "Mucho", amount: 3, items: [[{ style: "A" }, true], [{ style: "B" }, false]] },
    { name: "Poco", amount: 1, items: [[{ style: "C" }, true], [{ style: "D" }, false]] },
    { name: "Nada", amount: 0, items: [[{ style: "E" }, true]] },
  ]);
  const w = Object.fromEntries(seeds.map((s) => [s.style, s.weight]));
  assert.deepEqual(w, { A: 7.5, B: 2.5, C: 2 });
  // La cuota de la familia se respeta.
  assert.equal(w.A! + w.B!, 10);
});

test("búsqueda en MusicBrainz: solo acepta título y artista exactos, prefiere Album", () => {
  const hit = (id: string, title: string, artist: string, type = "Album", score = 100) => ({
    id,
    title,
    score,
    "primary-type": type,
    "artist-credit": [{ name: artist, artist: { name: artist } }],
  });
  const hits = [
    hit("single", "Pateando piedras", "Los Prisioneros", "Single", 100),
    hit("album", "Pateando Piedras", "Los Prisioneros", "Album", 90),
    hit("otro", "Pateando piedras (remaster)", "Los Prisioneros"),
  ];
  assert.equal(matchReleaseGroup(hits, "Pateando piedras", "Los Prisioneros"), "album");
  assert.equal(matchReleaseGroup(hits, "Pateando piedras", "Los Tres"), null);
  assert.equal(matchReleaseGroup([hit("t", "Canción de lejos", "Los Bunkers")], "Cancion De Lejos", "Los Bunkers"), "t");
  assert.equal(matchReleaseGroup([], "x", "y"), null);
});

test("luceneQuote escapa comillas y barras", () => {
  assert.equal(luceneQuote('Say "hi" \\o/'), '"Say \\"hi\\" \\\\o/"');
});

test("reediciones especiales: por año, sin contar formatos ni países", async () => {
  const { specialEditions } = await import("../scripts/catalog/versions.ts");
  const v = (format: string, released: string, title = "Disco") => ({ id: 1, format, released, title });
  assert.equal(
    specialEditions([
      v("LP, Album", "1991"), // original
      v("CD, Album, Reissue", "1996"), // reedición simple: no cuenta
      v("CD, Album, Remastered", "2009"),
      v("LP, Album, Remastered", "2009-10-01"), // mismo año, otro formato
      v("Cassette, Album, Remastered", "2009"),
      v("CD, Album, Deluxe Edition", "2011"),
      v("LP, Album", "2016", "Disco (25th Anniversary Edition)"), // marcado en el título
      v("CD, Album, Expanded", "0"),
      v("CD, Album, Expanded", ""), // sin fecha: cuentan juntas
    ]),
    4,
  );
  assert.equal(specialEditions([v("LP, Album", "1991"), v("CD, Album, Reissue", "2001")]), 0);
});
