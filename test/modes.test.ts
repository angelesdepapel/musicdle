import { test } from "node:test";
import assert from "node:assert/strict";
import { cropAround, largeCoverUrl, visibleSide } from "../src/logic/zoom.ts";
import { nextQuestion, type Question, satisfies, whyNot } from "../src/logic/chain.ts";
import { mulberry32 } from "../src/logic/daily.ts";
import { album } from "./helpers.ts";

test("zoom: parte en 10 %, a los 10 fallos se ve la mitad del área, luego entera", () => {
  assert.equal(visibleSide(0), 0.1);
  assert.ok(Math.abs(visibleSide(10) ** 2 - 0.5) < 1e-9);
  assert.ok(visibleSide(5) > visibleSide(4));
  assert.equal(visibleSide(14), 1);
  assert.equal(visibleSide(30), 1);
});

test("zoom: la ventana no se sale de la carátula", () => {
  assert.deepEqual(cropAround(0.5, 0.5, 0.2), { x: 0.4, y: 0.4, side: 0.2 });
  const c = cropAround(0.95, 0.02, 0.3);
  assert.ok(Math.abs(c.x - 0.7) < 1e-9);
  assert.equal(c.y, 0);
  assert.deepEqual(cropAround(0.3, 0.8, 1), { x: 0, y: 0, side: 1 });
});

test("zoom: pide la carátula grande de Cover Art Archive; otras URLs quedan igual", () => {
  assert.equal(
    largeCoverUrl("https://coverartarchive.org/release-group/abc/front-250"),
    "https://coverartarchive.org/release-group/abc/front-500",
  );
  assert.equal(largeCoverUrl("https://i.discogs.com/x.jpg"), "https://i.discogs.com/x.jpg");
});

const loveless = album({ id: "lv", title: "Loveless", artist: "my bloody valentine", year: 1991, country: "IE", styles: ["Shoegaze"] });

test("cadena: condiciones de cada pregunta", () => {
  const q = (x: Question, over: Parameters<typeof album>[0]) => satisfies(x, loveless, album({ id: "x", ...over }));
  assert.ok(q({ kind: "sameYear" }, { year: 1991 }));
  assert.ok(!q({ kind: "sameYear" }, { year: 1990 }));
  assert.ok(q({ kind: "older", years: 2 }, { year: 1989 }));
  assert.ok(!q({ kind: "older", years: 2 }, { year: 1993 }));
  assert.ok(q({ kind: "newer", years: 1 }, { year: 1992 }));
  assert.ok(q({ kind: "sameDecade" }, { year: 1999 }));
  assert.ok(q({ kind: "sameArtist" }, { artist: "my bloody valentine" }));
  assert.ok(q({ kind: "otherArtistSameCountry" }, { country: "IE", artist: "U2" }));
  assert.ok(!q({ kind: "otherArtistSameCountry" }, { country: "IE", artist: "my bloody valentine" }));
  assert.ok(q({ kind: "sharesStyle" }, { styles: ["Dream Pop", "Shoegaze"] }));
  assert.ok(!q({ kind: "sharesStyle" }, { styles: ["Techno"] }));
  // El mismo disco nunca vale.
  assert.ok(!satisfies({ kind: "sameYear" }, loveless, loveless));
});

test("cadena: idioma desconocido no empareja con otro desconocido", () => {
  const base = album({ id: "a", language: null });
  assert.ok(!satisfies({ kind: "sameLanguage" }, base, album({ id: "b", language: null })));
});

test("cadena: solo pregunta lo que tiene respuestas sin usar y no repite el tipo anterior", () => {
  const albums = [
    loveless,
    album({ id: "m1", artist: "my bloody valentine", year: 1988, country: "IE", styles: ["Noise Pop"] }),
    ...["a", "b", "c"].map((id) => album({ id, year: 1991, artist: id, country: "US", styles: ["Grunge"] })),
  ];
  const rand = mulberry32(1);
  for (let i = 0; i < 50; i++) {
    const q = nextQuestion(loveless, albums, new Set(["lv"]), { kind: "sameArtist" }, rand);
    assert.ok(q);
    assert.notEqual(q.kind, "sameArtist");
    // Toda pregunta elegida tiene al menos una respuesta.
    assert.ok(albums.some((a) => satisfies(q, loveless, a)));
  }
  // Si el único otro disco del artista ya se usó, no se pregunta por el artista.
  for (let i = 0; i < 50; i++) {
    const q = nextQuestion(loveless, albums, new Set(["lv", "m1"]), null, rand);
    assert.notEqual(q?.kind, "sameArtist");
  }
  assert.equal(nextQuestion(loveless, [loveless], new Set(["lv"]), null, rand), null);
});

test("cadena: explica por qué no sirve una respuesta", () => {
  assert.equal(whyNot({ kind: "sameYear" }, album({ year: 1993 })), "es de 1993");
  assert.equal(whyNot({ kind: "sameArtist" }, album({ artist: "Slowdive" })), "es de Slowdive");
});
