import { test } from "node:test";
import assert from "node:assert/strict";
import {
  areNeighborFamilies,
  COLOR_FAMILIES,
  colorFamily,
  hexToHsl,
  parseHex,
} from "../src/logic/color.ts";

test("parseHex acepta con y sin #, y rechaza basura", () => {
  assert.deepEqual(parseHex("#ff0033"), [255, 0, 51]);
  assert.deepEqual(parseHex("FF0033"), [255, 0, 51]);
  assert.throws(() => parseHex("#fff"));
  assert.throws(() => parseHex("rojo"));
});

test("hexToHsl de colores conocidos", () => {
  assert.deepEqual(hexToHsl("#ff0000"), { h: 0, s: 1, l: 0.5 });
  const azul = hexToHsl("#0000ff");
  assert.equal(azul.h, 240);
  const gris = hexToHsl("#808080");
  assert.equal(gris.s, 0);
});

test("familias de colores típicos de carátulas", () => {
  const casos: [string, string][] = [
    ["#000000", "negro"],
    ["#0d0d0f", "negro"],
    ["#ffffff", "blanco"],
    ["#f4f1ea", "blanco"],
    ["#808080", "gris"],
    ["#ff0033", "rojo"],
    ["#ff8800", "naranja"],
    ["#5c3a1e", "marrón"],
    ["#f2d000", "amarillo"],
    ["#2e8b57", "verde"],
    ["#00bcd4", "cian"],
    ["#1e3a8a", "azul"],
    ["#7b2cbf", "morado"],
    ["#ff69b4", "rosa"],
    ["#ffb3c1", "rosa"],
  ];
  for (const [hex, fam] of casos) assert.equal(colorFamily(hex), fam, hex);
});

test("la vecindad de familias es simétrica y nunca reflexiva", () => {
  for (const a of COLOR_FAMILIES) {
    assert.equal(areNeighborFamilies(a, a), false, a);
    for (const b of COLOR_FAMILIES) {
      assert.equal(areNeighborFamilies(a, b), areNeighborFamilies(b, a), `${a}/${b}`);
    }
  }
});
