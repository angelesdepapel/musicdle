/** Modo carátula: un pedazo de la carátula con mucho zoom que se aleja con cada fallo. */
import type { Album } from "../types.ts";
import { albumForDay, dayNumber, MODE_SEEDS, mulberry32 } from "../logic/daily.ts";
import { cropAround, focusPoint, largeCoverUrl, visibleSide } from "../logic/zoom.ts";
import { winChildren } from "../ui/album.ts";
import { combo } from "../ui/combo.ts";
import { el, plural, shareButton } from "../ui/dom.ts";
import { isObject, isStringArray, load, save } from "../ui/storage.ts";
import type { Ctx, Mode } from "./mode.ts";

interface SavedDay {
  guesses: string[];
}

const key = (dateKey: string) => `musicdle:caratula:${dateKey}`;

function loadDay(ctx: Ctx): SavedDay {
  const s = load<SavedDay>(key(ctx.dateKey), { guesses: [] }, (v): v is SavedDay => isObject(v) && isStringArray(v.guesses));
  return { guesses: s.guesses.filter((id) => ctx.byId.has(id)) };
}

const secretOf = (ctx: Ctx) =>
  albumForDay(
    ctx.albums.filter((a) => a.coverUrl),
    ctx.dateKey,
    MODE_SEEDS.caratula,
  );

export const cover: Mode = {
  id: "caratula",
  name: "Carátula",
  description: "Un pedazo de la carátula, con mucho zoom. Cada intento fallido la aleja un poco más.",
  progress(ctx) {
    const s = loadDay(ctx);
    if (s.guesses.includes(secretOf(ctx).id)) return "terminado";
    return s.guesses.length > 0 ? "en curso" : "nuevo";
  },
  mount(root, ctx) {
    const { byId, dateKey } = ctx;
    const secret = secretOf(ctx);
    const state = loadDay(ctx);
    const { cx, cy } = focusPoint(mulberry32(MODE_SEEDS.caratula ^ dayNumber(dateKey)));

    const won = () => state.guesses.includes(secret.id);
    const failed = () => state.guesses.filter((id) => id !== secret.id).length;

    const img = el("img", { className: "cover-zoom" });
    img.alt = "Pedazo de la carátula del disco del día";
    img.src = largeCoverUrl(secret.coverUrl!);
    img.draggable = false;
    img.addEventListener("error", () => {
      loading.textContent = "No se pudo cargar la carátula.";
    });
    // Cover Art Archive redirige a archive.org y a veces tarda unos segundos.
    const loading = el("p", { className: "cover-loading", text: "Cargando carátula…" });
    img.addEventListener("load", () => loading.remove());
    const frame = el("div", { className: "cover-frame" }, loading, img);
    const zoomInfo = el("p", { className: "cover-info" });

    const status = el("p", { className: "status" });
    status.setAttribute("aria-live", "polite");
    const input = combo({
      albums: ctx.albums,
      exclude: () => new Set(state.guesses),
      onPick: submit,
    });
    const winBox = el("section", { className: "win" });
    winBox.hidden = true;
    const misses = el("ol", { className: "misses" });
    misses.setAttribute("aria-label", "Intentos fallidos");

    const guessBox = el("section", { className: "guess" }, input.root, status);
    root.replaceChildren(el("section", { className: "cover-stage" }, frame, zoomInfo), guessBox, winBox, misses);

    function renderZoom(): void {
      const side = won() ? 1 : visibleSide(failed());
      const c = cropAround(cx, cy, side);
      img.style.width = `${100 / side}%`;
      img.style.left = `${(-c.x / side) * 100}%`;
      img.style.top = `${(-c.y / side) * 100}%`;
      zoomInfo.textContent = won()
        ? ""
        : side >= 1
          ? "Ya se ve la carátula entera."
          : `Se ve el ${Math.round(side * side * 100)} % de la carátula · ${plural(failed(), "intento fallido", "intentos fallidos")}`;
    }

    function renderMisses(): void {
      misses.replaceChildren(
        ...state.guesses
          .filter((id) => id !== secret.id)
          .reverse()
          .map((id) => {
            const a = byId.get(id)!;
            return el("li", {}, el("span", { className: "title", text: a.title }), el("span", { className: "artist", text: ` · ${a.artist}` }));
          }),
      );
    }

    function shareText(): string {
      const marks = state.guesses.map((id) => (id === secret.id ? "⬜" : "🟥")).join("");
      return `Musicdle carátula ${dateKey} · ${plural(state.guesses.length, "intento")}\n${marks}`;
    }

    function renderWin(): void {
      winBox.hidden = !won();
      if (!won()) return;
      winBox.replaceChildren(...winChildren(secret, `Lo adivinaste en ${plural(state.guesses.length, "intento")}.`), shareButton(shareText));
      input.finish("Vuelve mañana por otra carátula");
    }

    function submit(a: Album): boolean {
      if (won() || state.guesses.includes(a.id)) return false;
      state.guesses.push(a.id);
      save(key(dateKey), state);
      status.textContent = a.id === secret.id ? "" : `${a.title} no es.`;
      renderZoom();
      renderMisses();
      renderWin();
      return true;
    }

    renderZoom();
    renderMisses();
    renderWin();
    if (!won()) input.input.focus();
  },
};
