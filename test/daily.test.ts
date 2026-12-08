import { test } from "node:test";
import assert from "node:assert/strict";
import {
  albumForDay,
  dayNumber,
  EPOCH,
  localDateKey,
  seededShuffle,
} from "../src/logic/daily.ts";

const albums = Array.from({ length: 50 }, (_, i) => ({ id: `id-${String(i).padStart(3, "0")}` }));

test("dayNumber cuenta días desde EPOCH, también hacia atrás", () => {
  assert.equal(dayNumber(EPOCH), 0);
  assert.equal(dayNumber("2027-01-02"), 1);
  assert.equal(dayNumber("2026-12-31"), -1);
  assert.equal(dayNumber("2028-01-01"), 365);
});

test("localDateKey rellena con ceros", () => {
  assert.equal(localDateKey(new Date(2027, 0, 5)), "2027-01-05");
});

test("el barajado es determinista y es una permutación", () => {
  const a = seededShuffle(albums, 42);
  const b = seededShuffle(albums, 42);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, albums);
  assert.deepEqual(
    a.map((x) => x.id).sort(),
    albums.map((x) => x.id),
  );
});

test("el disco del día no depende del orden del JSON", () => {
  const reversed = albums.slice().reverse();
  for (const day of ["2027-01-01", "2027-03-15", "2026-12-08"]) {
    assert.equal(albumForDay(albums, day).id, albumForDay(reversed, day).id);
  }
});

test("no se repite un disco hasta recorrer todo el catálogo", () => {
  const seen = new Set<string>();
  for (let d = 0; d < albums.length; d++) {
    const key = new Date(Date.UTC(2027, 0, 1 + d)).toISOString().slice(0, 10);
    seen.add(albumForDay(albums, key).id);
  }
  assert.equal(seen.size, albums.length);
});
