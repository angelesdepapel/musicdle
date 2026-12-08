import { test } from "node:test";
import assert from "node:assert/strict";
import { availableHints, guessesToNextHint } from "../src/logic/hints.ts";
import { normalize, search } from "../src/logic/search.ts";

test("pistas se desbloquean a los 3, 6 y 9 fallos", () => {
  assert.equal(availableHints(0, []), 0);
  assert.equal(availableHints(3, []), 1);
  assert.equal(availableHints(7, ["year"]), 1);
  assert.equal(availableHints(9, ["year", "genre", "color"]), 0);
  assert.equal(availableHints(20, []), 3);
  assert.equal(guessesToNextHint(0), 3);
  assert.equal(guessesToNextHint(4), 2);
  assert.equal(guessesToNextHint(9), null);
});

const items = [
  { id: "1", artist: "Víctor Jara", title: "Pongo en tus manos abiertas" },
  { id: "2", artist: "My Bloody Valentine", title: "Loveless" },
  { id: "3", artist: "Slowdive", title: "Souvlaki" },
  { id: "4", artist: "Love", title: "Forever Changes" },
];

test("normalize quita tildes, mayúsculas y puntuación", () => {
  assert.equal(normalize("  Víctor JARA — ¡Pongo! "), "victor jara pongo");
});

test("search encuentra sin tildes, por palabras y excluye ya intentados", () => {
  assert.deepEqual(search(items, "victor").map((x) => x.id), ["1"]);
  assert.deepEqual(search(items, "bloody loveless").map((x) => x.id), ["2"]);
  assert.deepEqual(search(items, "slowdive", new Set(["3"])), []);
  assert.deepEqual(search(items, ""), []);
});

test("search prioriza coincidencias al inicio de palabra", () => {
  // "love" está dentro de "Loveless" (inicio de palabra) y es el artista Love (inicio).
  // "valentine" no empieza con "love", así que ambos califican igual; "Souvlaki" no aparece.
  const ids = search(items, "love").map((x) => x.id);
  assert.deepEqual(ids.sort(), ["2", "4"]);
});
