/** Piezas para mostrar un disco. */
import type { Album } from "../types.ts";
import { countryName, languageName } from "../logic/compare.ts";
import { colorFamily } from "../logic/color.ts";
import { el } from "./dom.ts";

export function coverImg(a: Album, className?: string): HTMLImageElement {
  const img = el("img", { className });
  if (a.coverUrl) img.src = a.coverUrl;
  img.alt = `Carátula de ${a.title}`;
  return img;
}

/** Carátula, título y artista del disco adivinado (cuadro de victoria). */
export function winChildren(a: Album, message: string): Node[] {
  return [
    el("h2", { text: "Era…" }),
    coverImg(a),
    el("div", { className: "album-name", text: a.title }),
    el("div", { text: `${a.artist} · ${a.year}` }),
    el("p", { text: message }),
  ];
}

/** Ficha con los datos que usan las preguntas del modo cadena. */
export function albumCard(a: Album): HTMLElement {
  const sw = el("span", { className: "swatch" });
  sw.style.background = a.coverColor;
  const row = (k: string, ...v: (Node | string)[]) => el("div", {}, el("dt", { text: k }), el("dd", {}, ...v));
  return el(
    "div",
    { className: "album-card" },
    coverImg(a),
    el(
      "div",
      {},
      el("div", { className: "album-name", text: a.title }),
      el("div", { className: "artist", text: a.artist }),
      el(
        "dl",
        {},
        row("Año", String(a.year)),
        row("País", a.country ? countryName(a.country) : "—"),
        row("Idioma", a.language ? languageName(a.language) : "—"),
        row("Género", (a.styles.length > 0 ? a.styles : a.genres).join(", ") || "—"),
        row("Color", sw, colorFamily(a.coverColor)),
      ),
    ),
  );
}
