import "./style.css";
import type { Album, Catalog } from "./types.ts";
import {
  CATEGORIES,
  CATEGORY_NAMES,
  type Category,
  type Cell,
  compareAlbums,
  displayValue,
} from "./logic/compare.ts";
import { albumForDay, localDateKey } from "./logic/daily.ts";
import { availableHints, guessesToNextHint } from "./logic/hints.ts";
import { search } from "./logic/search.ts";

// ---------- Estado guardado (solo comodidad: si localStorage falla, se juega igual) ----------

interface SavedDay {
  guesses: string[];
  hints: Category[];
}

function storageKey(dateKey: string): string {
  return `musicdle:${dateKey}`;
}

function load(dateKey: string): SavedDay {
  try {
    const raw = localStorage.getItem(storageKey(dateKey));
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SavedDay>;
      return {
        guesses: Array.isArray(parsed.guesses) ? parsed.guesses : [],
        hints: Array.isArray(parsed.hints)
          ? parsed.hints.filter((h): h is Category => CATEGORIES.includes(h))
          : [],
      };
    }
  } catch {
    /* sin almacenamiento */
  }
  return { guesses: [], hints: [] };
}

function save(dateKey: string, s: SavedDay): void {
  try {
    localStorage.setItem(storageKey(dateKey), JSON.stringify(s));
  } catch {
    /* sin almacenamiento */
  }
}

// ---------- DOM ----------

function $<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`falta #${id}`);
  return el as T;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: { className?: string; text?: string } = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (props.className) e.className = props.className;
  if (props.text !== undefined) e.textContent = props.text;
  e.append(...children);
  return e;
}

const input = $<HTMLInputElement>("guess-input");
const list = $<HTMLUListElement>("suggestions");
const status = $<HTMLParagraphElement>("status");
const hintInfo = $<HTMLSpanElement>("hint-info");
const hintButtons = $<HTMLDivElement>("hint-buttons");
const hintRevealed = $<HTMLDListElement>("hint-revealed");
const winBox = $<HTMLElement>("win");
const board = $<HTMLTableElement>("board");

// ---------- Juego ----------

async function loadCatalog(): Promise<Catalog> {
  const res = await fetch(new URL("catalog.json", document.baseURI));
  if (!res.ok) throw new Error(`no se pudo cargar el catálogo (${res.status})`);
  return (await res.json()) as Catalog;
}

function start(catalog: Catalog): void {
  const albums = catalog.albums;
  const byId = new Map(albums.map((a) => [a.id, a]));
  const dateKey = localDateKey(new Date());
  const secret = albumForDay(albums, dateKey);
  const state = load(dateKey);
  // Ignora intentos guardados de discos que ya no están en el catálogo.
  state.guesses = state.guesses.filter((id) => byId.has(id));

  $("date").textContent = dateKey;
  $("sample-banner").hidden = !catalog.sample;

  let suggestions: Album[] = [];
  let selected = -1;

  const won = () => state.guesses.includes(secret.id);
  const failed = () => state.guesses.filter((id) => id !== secret.id).length;

  // Encabezado del tablero
  board.tHead!.replaceChildren(
    el(
      "tr",
      {},
      el("th", { text: "Disco" }),
      ...CATEGORIES.map((c) => el("th", { text: CATEGORY_NAMES[c] })),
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
    if (cell.direction) {
      td.append(el("span", { className: "arrow", text: cell.direction === "mas" ? "↑" : "↓" }));
    }
    td.title = `${CATEGORY_NAMES[cell.category]}: ${cell.verdict}`;
    return td;
  }

  function rowNode(guess: Album, isNew: boolean): HTMLTableRowElement {
    const tr = el(
      "tr",
      { className: isNew ? "new" : "" },
      el(
        "td",
        { className: "album" },
        el("span", { className: "title", text: guess.title }),
        el("span", { className: "artist", text: guess.artist }),
      ),
      ...compareAlbums(guess, secret).map((c) => cellNode(c, guess)),
    );
    return tr;
  }

  function renderBoard(newestIsNew: boolean): void {
    const rows = state.guesses
      .slice()
      .reverse()
      .map((id, i) => rowNode(byId.get(id)!, newestIsNew && i === 0));
    board.tBodies[0]!.replaceChildren(...rows);
  }

  function renderHints(): void {
    const avail = won() ? 0 : availableHints(failed(), state.hints);
    const next = guessesToNextHint(failed());
    if (won()) hintInfo.textContent = "";
    else if (avail > 0) hintInfo.textContent = `${avail} disponible${avail > 1 ? "s" : ""}: elige una categoría`;
    else if (next !== null) hintInfo.textContent = `próxima en ${next} intento${next > 1 ? "s" : ""}`;
    else hintInfo.textContent = "ya usaste las tres";

    hintButtons.replaceChildren(
      ...(avail > 0
        ? CATEGORIES.filter((c) => !state.hints.includes(c)).map((c) => {
            const b = el("button", { text: CATEGORY_NAMES[c] });
            b.type = "button";
            b.addEventListener("click", () => {
              state.hints.push(c);
              save(dateKey, state);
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
    const n = state.guesses.length;
    const pistas = state.hints.length > 0 ? ` · ${state.hints.length} pista${state.hints.length > 1 ? "s" : ""}` : "";
    return `Musicdle ${dateKey} · ${n} intento${n > 1 ? "s" : ""}${pistas}\n${lines.join("\n")}`;
  }

  function renderWin(): void {
    winBox.hidden = !won();
    if (!won()) return;
    const children: Node[] = [el("h2", { text: "Era…" })];
    if (secret.coverUrl) {
      const img = el("img");
      img.src = secret.coverUrl;
      img.alt = `Carátula de ${secret.title}`;
      children.push(img);
    }
    const share = el("button", { text: "Copiar resultado" });
    share.type = "button";
    share.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(shareText());
        share.textContent = "Copiado";
      } catch {
        share.textContent = "No se pudo copiar";
      }
    });
    children.push(
      el("div", { className: "album-name", text: secret.title }),
      el("div", { text: `${secret.artist} · ${secret.year}` }),
      el("p", {
        text: `Lo adivinaste en ${state.guesses.length} intento${state.guesses.length > 1 ? "s" : ""}.`,
      }),
      share,
    );
    winBox.replaceChildren(...children);
    input.disabled = true;
    input.placeholder = "Vuelve mañana por otro disco";
  }

  // ---------- Autocompletado ----------

  function closeList(): void {
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    selected = -1;
  }

  function renderList(): void {
    if (suggestions.length === 0) {
      closeList();
      return;
    }
    list.replaceChildren(
      ...suggestions.map((a, i) => {
        const li = el(
          "li",
          {},
          el("span", { text: a.title }),
          el("span", { className: "artist", text: a.artist }),
        );
        li.id = `sug-${i}`;
        li.setAttribute("role", "option");
        li.setAttribute("aria-selected", String(i === selected));
        // mousedown para que no se pierda el foco antes del click
        li.addEventListener("mousedown", (ev) => {
          ev.preventDefault();
          submit(a);
        });
        return li;
      }),
    );
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
    if (selected >= 0) {
      input.setAttribute("aria-activedescendant", `sug-${selected}`);
      list.children[selected]?.scrollIntoView({ block: "nearest" });
    }
  }

  function submit(a: Album): void {
    if (won() || state.guesses.includes(a.id)) return;
    state.guesses.push(a.id);
    save(dateKey, state);
    input.value = "";
    suggestions = [];
    closeList();
    status.textContent = a.id === secret.id ? "" : `${a.title} no es.`;
    renderBoard(true);
    renderHints();
    renderWin();
  }

  input.addEventListener("input", () => {
    suggestions = search(albums, input.value, new Set(state.guesses));
    selected = suggestions.length > 0 ? 0 : -1;
    renderList();
  });

  input.addEventListener("keydown", (ev) => {
    if (ev.key === "ArrowDown" && suggestions.length > 0) {
      ev.preventDefault();
      selected = (selected + 1) % suggestions.length;
      renderList();
    } else if (ev.key === "ArrowUp" && suggestions.length > 0) {
      ev.preventDefault();
      selected = (selected - 1 + suggestions.length) % suggestions.length;
      renderList();
    } else if (ev.key === "Enter") {
      ev.preventDefault();
      const pick = suggestions[selected];
      if (pick) submit(pick);
    } else if (ev.key === "Escape") {
      closeList();
    }
  });

  input.addEventListener("blur", closeList);

  renderBoard(false);
  renderHints();
  renderWin();
  if (!won()) input.focus();
}

loadCatalog().then(start, (err: unknown) => {
  status.textContent = err instanceof Error ? err.message : String(err);
  input.disabled = true;
});
