import { test } from "node:test";
import assert from "node:assert/strict";
import { CATEGORIES, compareAlbums, compareCategory } from "../src/logic/compare.ts";
import { album } from "./helpers.ts";

test("el mismo disco es todo verde y sin flechas", () => {
  const a = album();
  for (const cell of compareAlbums(a, a)) {
    assert.equal(cell.verdict, "correcto", cell.category);
    assert.equal(cell.direction, null, cell.category);
  }
  assert.equal(compareAlbums(a, a).length, CATEGORIES.length);
});

test("año: exacto, cerca (±5) y lejos, con flecha hacia el secreto", () => {
  const secret = album({ year: 1991 });
  assert.deepEqual(compareCategory("year", album({ year: 1991 }), secret), {
    category: "year",
    verdict: "correcto",
    direction: null,
  });
  assert.equal(compareCategory("year", album({ year: 1986 }), secret).verdict, "cerca");
  assert.equal(compareCategory("year", album({ year: 1986 }), secret).direction, "mas");
  assert.equal(compareCategory("year", album({ year: 1985 }), secret).verdict, "lejos");
  assert.equal(compareCategory("year", album({ year: 2001 }), secret).direction, "menos");
});

test("rangos: mismo rango verde, rango vecino amarillo, otro rojo", () => {
  const secret = album({ tracks: 11 }); // 11–12
  assert.equal(compareCategory("tracks", album({ tracks: 12 }), secret).verdict, "correcto");
  const vecino = compareCategory("tracks", album({ tracks: 10 }), secret); // 10
  assert.equal(vecino.verdict, "cerca");
  assert.equal(vecino.direction, "mas");
  const lejos = compareCategory("tracks", album({ tracks: 25 }), secret); // 16+
  assert.equal(lejos.verdict, "lejos");
  assert.equal(lejos.direction, "menos");
});

test("mismo rango aunque el número exacto difiera no da flecha", () => {
  const cell = compareCategory("collectors", album({ collectors: 6_000 }), album({ collectors: 11_000 }));
  assert.equal(cell.verdict, "correcto");
  assert.equal(cell.direction, null);
});

test("género: estilos iguales, solapados o distintos", () => {
  const secret = album({ genres: ["Rock"], styles: ["Shoegaze", "Dream Pop"] });
  const igual = album({ genres: ["Rock"], styles: ["Dream Pop", "Shoegaze"] });
  const solapa = album({ genres: ["Rock"], styles: ["Shoegaze", "Noise"] });
  const mismoGenero = album({ genres: ["Rock"], styles: ["Grunge"] });
  const nada = album({ genres: ["Electronic"], styles: ["Techno"] });
  assert.equal(compareCategory("genre", igual, secret).verdict, "correcto");
  assert.equal(compareCategory("genre", solapa, secret).verdict, "cerca");
  assert.equal(compareCategory("genre", mismoGenero, secret).verdict, "cerca");
  assert.equal(compareCategory("genre", nada, secret).verdict, "lejos");
});

test("género: sin estilos se comparan los géneros", () => {
  const secret = album({ genres: ["Jazz"], styles: [] });
  assert.equal(
    compareCategory("genre", album({ genres: ["Jazz"], styles: ["Bop"] }), secret).verdict,
    "correcto",
  );
});

test("idioma y país: exactos, incluido null (instrumental / desconocido)", () => {
  assert.equal(
    compareCategory("language", album({ language: null }), album({ language: null })).verdict,
    "correcto",
  );
  assert.equal(
    compareCategory("language", album({ language: "es" }), album({ language: "en" })).verdict,
    "lejos",
  );
  assert.equal(
    compareCategory("country", album({ country: "CL" }), album({ country: "AR" })).verdict,
    "lejos",
  );
});

test("color: misma familia verde, vecina amarilla, otra roja", () => {
  const secret = album({ coverColor: "#1e3a8a" }); // azul
  assert.equal(compareCategory("color", album({ coverColor: "#2040a0" }), secret).verdict, "correcto");
  assert.equal(compareCategory("color", album({ coverColor: "#00bcd4" }), secret).verdict, "cerca");
  assert.equal(compareCategory("color", album({ coverColor: "#ff0033" }), secret).verdict, "lejos");
});
