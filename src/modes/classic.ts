/** Modo clásico: adivinar el disco del día por categorías (verde, amarillo, rojo). */
import type { Album } from "../types.ts";
import {
  CATEGORIES,
  CATEGORY_DESCRIPTIONS,
  CATEGORY_NAMES,
  type Category,
  type Cell,
  compareAlbums,
  displayValue,
} from "../logic/compare.ts";
import { albumForDay, MODE_SEEDS } from "../logic/daily.ts";
import { availableHints, guessesToNextHint } from "../logic/hints.ts";
import { combo } from "../ui/combo.ts";
import { el, plural, reducedMotion, shareButton } from "../ui/dom.ts";
import { isObject, isStringArray, load, save } from "../ui/storage.ts";
import { withTip } from "../ui/tip.ts";
import { winChildren } from "../ui/album.ts";
import type { Ctx, Mode } from "./mode.ts";

/** Pausa entre celdas al revelar un intento (2,5 por segundo); igual que en style.css. */
const REVEAL_MS = 400;

interface SavedDay {
  guesses: string[];
  hints: Category[];
}

const key = (dateKey: string) => `musicdle:${dateKey}`;

function loadDay(ctx: Ctx): SavedDay {
  const s = load<SavedDay>(key(ctx.dateKey), { guesses: [], hints: [] }, (v): v is SavedDay =>
    isObject(v) && isStringArray(v.guesses) && isStringArray(v.hints),
  );
  return {
    // Ignora intentos de discos que ya no están en el catálogo.
    guesses: s.guesses.filter((id) => ctx.byId.has(id)),
    hints: s.hints.filter((h): h is Category => (CATEGORIES as readonly string[]).includes(h)),
  };
}

const secretOf = (ctx: Ctx) => albumForDay(ctx.albums, ctx.dateKey, MODE_SEEDS.clasico);

export const classic: Mode = {
  id: "clasico",
  name: "Clásico",
  description: "Adivina el disco del día. Cada intento te dice qué tan cerca estás en año, género, país, duración y más.",
  progress(ctx) {
    const s = loadDay(ctx);
    if (s.guesses.includes(secretOf(ctx).id)) return "terminado";
    return s.guesses.length > 0 ? "en curso" : "nuevo";
  },
  mount(root, ctx) {
    const { byId, dateKey } = ctx;
    const secret = secretOf(ctx);
    const state = loadDay(ctx);
    let revealing = false;

    const won = () => state.guesses.includes(secret.id);
    const failed = () => state.guesses.filter((id) => id !== secret.id).length;

    const status = el("p", { className: "status" });
    status.setAttribute("aria-live", "polite");
    const input = combo({
      albums: ctx.albums,
      exclude: () => new Set(state.guesses),
      onPick: submit,
    });
    const hintInfo = el("span", { className: "hint-info" });
    const hintButtons = el("div", { className: "hint-buttons" });
    const hintRevealed = el("dl", { className: "hint-revealed" });
    const winBox = el("section", { className: "win" });
    winBox.hidden = true;
    winBox.setAttribute("aria-live", "polite");
    const board = el("table", { className: "board-table" }, el("thead"), el("tbody"));

    const guessBox = el("section", { className: "guess" }, input.root, status);
    guessBox.setAttribute("aria-label", "Proponer un disco");
    const hintsBox = el(
      "section",
      { className: "hints" },
      el("div", { className: "hints-head" }, el("h2", { text: "Pistas" }), hintInfo),
      hintButtons,
      hintRevealed,
    );
    hintsBox.setAttribute("aria-label", "Pistas");
    const boardBox = el(
      "section",
      { className: "board" },
      el("div", { className: "board-scroll" }, board),
      el(
        "p",
        { className: "legend" },
        el("span", { className: "chip correcto", text: "igual" }),
        el("span", { className: "chip cerca", text: "cerca" }),
        el("span", { className: "chip lejos", text: "lejos" }),
        el("span", { text: "↑ el disco del día es mayor · ↓ es menor" }),
      ),
    );
    boardBox.setAttribute("aria-label", "Intentos");
    root.replaceChildren(guessBox, hintsBox, winBox, boardBox);

    board.tHead!.replaceChildren(
      el(
        "tr",
        {},
        el("th", { text: "Disco" }),
        ...CATEGORIES.map((c) => {
          const th = el("th", { className: "has-tip", text: CATEGORY_NAMES[c] });
          withTip(th, CATEGORY_DESCRIPTIONS[c]);
          return th;
        }),
      ),
    );

    function cellNode(cell: Cell, guess: Album): HTMLTableCellElement {
      const td = el("td", { className: cell.verdict });
      if (cell.category === "color") {
        const sw = el("span", { className: "swatch" });
        sw.style.background = guess.coverColor;
        td.append(sw);
      }
      td.append(displayValue(cell.category, guess));
      if (cell.direction) td.append(el("span", { className: "arrow", text: cell.direction === "mas" ? "↑" : "↓" }));
      td.title = `${CATEGORY_NAMES[cell.category]}: ${cell.verdict}`;
      return td;
    }

    function renderBoard(newestIsNew: boolean): void {
      const rows = state.guesses
        .slice()
        .reverse()
        .map((id, i) => {
          const g = byId.get(id)!;
          return el(
            "tr",
            { className: newestIsNew && i === 0 ? "new" : "" },
            el(
              "td",
              { className: "album" },
              el("span", { className: "title", text: g.title }),
              el("span", { className: "artist", text: g.artist }),
            ),
            ...compareAlbums(g, secret).map((c) => cellNode(c, g)),
          );
        });
      // Cada celda de la fila nueva espera su turno (la 0 es el nombre del disco).
      if (newestIsNew) [...(rows[0]?.cells ?? [])].forEach((td, i) => td.style.setProperty("--i", String(i)));
      board.tBodies[0]!.replaceChildren(...rows);
    }

    function renderHints(): void {
      const avail = won() ? 0 : availableHints(failed(), state.hints);
      const next = guessesToNextHint(failed());
      if (won()) hintInfo.textContent = "";
      else if (avail > 0) hintInfo.textContent = `${avail} disponible${avail > 1 ? "s" : ""}: elige una categoría`;
      else if (next !== null) hintInfo.textContent = `próxima en ${plural(next, "intento")}`;
      else hintInfo.textContent = "ya usaste las tres";

      hintButtons.replaceChildren(
        ...(avail > 0
          ? CATEGORIES.filter((c) => !state.hints.includes(c)).map((c) => {
              const b = el("button", { text: CATEGORY_NAMES[c] });
              b.type = "button";
              withTip(b, CATEGORY_DESCRIPTIONS[c]);
              b.addEventListener("click", () => {
                state.hints.push(c);
                save(key(dateKey), state);
                renderHints();
              });
              return b;
            })
          : []),
      );

      hintRevealed.replaceChildren(
        ...state.hints.map((c) => {
          const dd = el("dd");
          if (c === "color") {
            const sw = el("span", { className: "swatch" });
            sw.style.background = secret.coverColor;
            dd.append(sw, secret.coverColor);
          } else {
            dd.textContent = displayValue(c, secret);
          }
          return el("div", {}, el("dt", { text: CATEGORY_NAMES[c] }), dd);
        }),
      );
    }

    function shareText(): string {
      const mark = { correcto: "⬜", cerca: "🔲", lejos: "🟥" } as const;
      const lines = state.guesses.map((id) =>
        compareAlbums(byId.get(id)!, secret)
          .map((c) => mark[c.verdict])
          .join(""),
      );
      const pistas = state.hints.length > 0 ? ` · ${plural(state.hints.length, "pista")}` : "";
      return `Musicdle clásico ${dateKey} · ${plural(state.guesses.length, "intento")}${pistas}\n${lines.join("\n")}`;
    }

    function renderWin(): void {
      winBox.hidden = !won();
      if (!won()) return;
      winBox.replaceChildren(...winChildren(secret, `Lo adivinaste en ${plural(state.guesses.length, "intento")}.`), shareButton(shareText));
      input.finish("Vuelve mañana por otro disco");
    }

    function submit(a: Album): boolean {
      if (revealing || won() || state.guesses.includes(a.id)) return false;
      state.guesses.push(a.id);
      save(key(dateKey), state);
      status.textContent = "";
      renderBoard(true);
      // El resultado (no es / ganaste / pista nueva) aparece cuando termina de revelarse la fila.
      const wait = reducedMotion.matches ? 0 : CATEGORIES.length * REVEAL_MS + 350;
      revealing = true;
      setTimeout(() => {
        revealing = false;
        status.textContent = a.id === secret.id ? "" : `${a.title} no es.`;
        renderHints();
        renderWin();
      }, wait);
      return true;
    }

    renderBoard(false);
    renderHints();
    renderWin();
    if (!won()) input.input.focus();
  },
};

