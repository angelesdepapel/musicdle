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
import { Cancelled, loadAlbum, type Suggestion, suggestAlbums } from "./online/musicbrainz.ts";
import { randomAlbum } from "./online/random.ts";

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

const subtitle = $<HTMLParagraphElement>("subtitle");
const sampleBanner = $<HTMLParagraphElement>("sample-banner");
const randomBar = $<HTMLDivElement>("random-bar");
const newGameBtn = $<HTMLButtonElement>("new-game");
const giveUpBtn = $<HTMLButtonElement>("give-up");
const input = $<HTMLInputElement>("guess-input");
const list = $<HTMLUListElement>("suggestions");
const status = $<HTMLParagraphElement>("status");
const hintInfo = $<HTMLSpanElement>("hint-info");
const hintButtons = $<HTMLDivElement>("hint-buttons");
const hintRevealed = $<HTMLDListElement>("hint-revealed");
const winBox = $<HTMLElement>("win");
const board = $<HTMLTableElement>("board");

// ---------- almacenamiento (comodidad: si falla, se juega igual) ----------

function readStore<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeStore(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* sin almacenamiento */
  }
}

// ---------- juego genérico ----------

interface GameState {
  guesses: Album[];
  hints: Category[];
  gaveUp: boolean;
}

interface GameSpec {
  secret: Album;
  categories: readonly Category[];
  shareLabel: string;
  canGiveUp: boolean;
  /** Búsqueda para el autocompletado; `debounceMs` > 0 si consulta la red. */
  suggest(text: string, isStale: () => boolean): Promise<Suggestion[]>;
  debounceMs: number;
  /** Datos completos del disco elegido. */
  resolve(s: Suggestion): Promise<Album>;
  state: GameState;
  save(state: GameState): void;
}

const plural = (n: number, s: string) => `${n} ${s}${n === 1 ? "" : "s"}`;

function playGame(spec: GameSpec, signal: AbortSignal): void {
  const { secret, categories, state } = spec;
  const on = <K extends keyof HTMLElementEventMap>(
    target: HTMLElement,
    type: K,
    fn: (ev: HTMLElementEventMap[K]) => void,
  ) => target.addEventListener(type, fn, { signal });

  let suggestions: Suggestion[] = [];
  let selected = -1;
  let busy = false;
  let queryToken = 0;
  let debounce: ReturnType<typeof setTimeout> | undefined;

  const won = () => state.guesses.some((g) => g.id === secret.id);
  const over = () => won() || state.gaveUp;
  const failed = () => state.guesses.filter((g) => g.id !== secret.id).length;

  input.disabled = false;
  input.value = "";
  input.placeholder = "Escribe un disco o artista…";
  status.textContent = "";
  giveUpBtn.disabled = false;

  board.tHead!.replaceChildren(
    el("tr", {}, el("th", { text: "Disco" }), ...categories.map((c) => el("th", { text: CATEGORY_NAMES[c] }))),
  );

  function cellNode(cell: Cell, guess: Album): HTMLTableCellElement {
    const td = el("td", { className: cell.verdict });
    if (cell.category === "color" && !guess.missing?.includes("color")) {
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
      .map((g, i) =>
        el(
          "tr",
          { className: newestIsNew && i === 0 ? "new" : "" },
          el(
            "td",
            { className: "album" },
            el("span", { className: "title", text: g.title }),
            el("span", { className: "artist", text: g.artist }),
          ),
          ...compareAlbums(g, secret, categories).map((c) => cellNode(c, g)),
        ),
      );
    board.tBodies[0]!.replaceChildren(...rows);
  }

  function renderHints(): void {
    const avail = over() ? 0 : availableHints(failed(), state.hints);
    const next = guessesToNextHint(failed());
    if (over()) hintInfo.textContent = "";
    else if (avail > 0) hintInfo.textContent = `${avail} disponible${avail > 1 ? "s" : ""}: elige una categoría`;
    else if (next !== null) hintInfo.textContent = `próxima en ${plural(next, "intento")}`;
    else hintInfo.textContent = "ya usaste las tres";

    hintButtons.replaceChildren(
      ...(avail > 0
        ? categories
            .filter((c) => !state.hints.includes(c))
            .map((c) => {
              const b = el("button", { text: CATEGORY_NAMES[c] });
              b.type = "button";
              b.addEventListener("click", () => {
                state.hints.push(c);
                spec.save(state);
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
    const lines = state.guesses.map((g) =>
      compareAlbums(g, secret, categories)
        .map((c) => mark[c.verdict])
        .join(""),
    );
    const pistas = state.hints.length > 0 ? ` · ${plural(state.hints.length, "pista")}` : "";
    const result = state.gaveUp ? "me rendí" : plural(state.guesses.length, "intento");
    return `Musicdle ${spec.shareLabel} · ${result}${pistas}\n${lines.join("\n")}`;
  }

  function renderEnd(): void {
    winBox.hidden = !over();
    winBox.classList.toggle("lost", state.gaveUp && !won());
    if (!over()) return;
    const children: Node[] = [el("h2", { text: won() ? "¡Era…" : "Era…" })];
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
        text: won() ? `Lo adivinaste en ${plural(state.guesses.length, "intento")}.` : "Te rendiste.",
      }),
      share,
    );
    winBox.replaceChildren(...children);
    input.disabled = true;
    input.placeholder = spec.canGiveUp ? "Pide otro disco arriba" : "Vuelve mañana por otro disco";
    giveUpBtn.disabled = true;
    closeList();
  }

  // ---------- autocompletado ----------

  function closeList(): void {
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    selected = -1;
  }

  function showInfo(text: string): void {
    list.replaceChildren(el("li", { className: "info", text }));
    list.hidden = false;
  }

  function renderList(): void {
    if (suggestions.length === 0) {
      closeList();
      return;
    }
    list.replaceChildren(
      ...suggestions.map((s, i) => {
        const li = el(
          "li",
          {},
          el("span", { text: s.title }),
          el("span", { className: "artist", text: [s.artist, s.detail].filter(Boolean).join(" · ") }),
        );
        li.id = `sug-${i}`;
        li.setAttribute("role", "option");
        li.setAttribute("aria-selected", String(i === selected));
        li.addEventListener("mousedown", (ev) => {
          ev.preventDefault(); // que no se pierda el foco antes del click
          void submit(s);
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

  async function runQuery(): Promise<void> {
    const token = ++queryToken;
    const text = input.value;
    if (!text.trim()) {
      suggestions = [];
      closeList();
      return;
    }
    if (spec.debounceMs > 0) showInfo("Buscando…");
    try {
      const res = await spec.suggest(text, () => token !== queryToken || signal.aborted);
      if (token !== queryToken || signal.aborted) return;
      const guessed = new Set(state.guesses.map((g) => g.id));
      suggestions = res.filter((s) => !guessed.has(s.id));
      selected = suggestions.length > 0 ? 0 : -1;
      if (suggestions.length === 0 && spec.debounceMs > 0) showInfo("Sin resultados");
      else renderList();
    } catch (err) {
      if (err instanceof Cancelled || token !== queryToken) return;
      showInfo(err instanceof Error ? err.message : String(err));
    }
  }

  async function submit(s: Suggestion): Promise<void> {
    if (over() || busy || state.guesses.some((g) => g.id === s.id)) return;
    busy = true;
    queryToken++;
    suggestions = [];
    closeList();
    input.value = "";
    input.disabled = true;
    status.textContent = `Cargando ${s.title}…`;
    try {
      const album = await spec.resolve(s);
      if (signal.aborted) return;
      state.guesses.push(album);
      spec.save(state);
      status.textContent = album.id === secret.id ? "" : `${album.title} no es.`;
      renderBoard(true);
      renderHints();
      renderEnd();
    } catch (err) {
      if (!signal.aborted) status.textContent = `No pude cargar ese disco: ${err instanceof Error ? err.message : err}`;
    } finally {
      busy = false;
      if (!over() && !signal.aborted) {
        input.disabled = false;
        input.focus();
      }
    }
  }

  on(input, "input", () => {
    clearTimeout(debounce);
    if (spec.debounceMs > 0) debounce = setTimeout(() => void runQuery(), spec.debounceMs);
    else void runQuery();
  });

  on(input, "keydown", (ev) => {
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
      if (pick) void submit(pick);
    } else if (ev.key === "Escape") {
      closeList();
    }
  });

  on(input, "blur", closeList);

  if (spec.canGiveUp) {
    on(giveUpBtn, "click", () => {
      if (over()) return;
      state.gaveUp = true;
      spec.save(state);
      renderHints();
      renderEnd();
    });
  }

  signal.addEventListener("abort", () => {
    clearTimeout(debounce);
    queryToken++;
  });

  renderBoard(false);
  renderHints();
  renderEnd();
  if (!over()) input.focus();
}

function clearBoard(message: string): void {
  board.tHead!.replaceChildren();
  board.tBodies[0]!.replaceChildren();
  hintInfo.textContent = "";
  hintButtons.replaceChildren();
  hintRevealed.replaceChildren();
  winBox.hidden = true;
  input.value = "";
  input.disabled = true;
  list.hidden = true;
  status.textContent = message;
}

// ---------- modo diario (base curada) ----------

let catalogPromise: Promise<Catalog> | null = null;

function loadCatalog(): Promise<Catalog> {
  catalogPromise ??= fetch(new URL("catalog.json", document.baseURI)).then((res) => {
    if (!res.ok) throw new Error(`no se pudo cargar el catálogo (${res.status})`);
    return res.json() as Promise<Catalog>;
  });
  return catalogPromise;
}

async function startDaily(signal: AbortSignal): Promise<void> {
  randomBar.hidden = true;
  const dateKey = localDateKey(new Date());
  subtitle.textContent = `Adivina el disco del día · ${dateKey}`;
  clearBoard("Cargando catálogo…");
  const catalog = await loadCatalog();
  if (signal.aborted) return;
  sampleBanner.hidden = !catalog.sample;

  const albums = catalog.albums;
  const byId = new Map(albums.map((a) => [a.id, a]));
  const secret = albumForDay(albums, dateKey);
  const key = `musicdle:${dateKey}`;
  const saved = readStore<{ guesses?: string[]; hints?: string[]; gaveUp?: boolean }>(key);
  const state: GameState = {
    guesses: (saved?.guesses ?? []).flatMap((id) => byId.get(id) ?? []),
    hints: (saved?.hints ?? []).filter((h): h is Category => CATEGORIES.includes(h as Category)),
    gaveUp: false,
  };
  status.textContent = "";

  playGame(
    {
      secret,
      categories: CATEGORIES,
      shareLabel: dateKey,
      canGiveUp: false,
      debounceMs: 0,
      suggest: async (text) =>
        search(albums, text).map((a) => ({ id: a.id, title: a.title, artist: a.artist, detail: String(a.year) })),
      resolve: async (s) => byId.get(s.id)!,
      state,
      save: (s) => writeStore(key, { guesses: s.guesses.map((g) => g.id), hints: s.hints }),
    },
    signal,
  );
}

// ---------- modo aleatorio (MusicBrainz en vivo) ----------

async function startRandom(signal: AbortSignal): Promise<void> {
  randomBar.hidden = false;
  sampleBanner.hidden = true;
  subtitle.textContent = "Un disco al azar entre los más populares de cada género";
  newGameBtn.disabled = true;
  giveUpBtn.disabled = true;
  clearBoard("Buscando un disco al azar…");
  try {
    const { album } = await randomAlbum((msg) => {
      if (!signal.aborted) status.textContent = msg;
    });
    if (signal.aborted) return;
    status.textContent = "";
    playGame(
      {
        secret: album,
        categories: CATEGORIES,
        shareLabel: "aleatorio",
        canGiveUp: true,
        debounceMs: 400,
        suggest: suggestAlbums,
        resolve: (s) => loadAlbum(s.id),
        state: { guesses: [], hints: [], gaveUp: false },
        save: () => {},
      },
      signal,
    );
  } catch (err) {
    if (!signal.aborted) status.textContent = err instanceof Error ? err.message : String(err);
  } finally {
    if (!signal.aborted) newGameBtn.disabled = false;
  }
}

// ---------- cambio de modo ----------

type Mode = "diario" | "aleatorio";
const MODE_KEY = "musicdle:modo";
let current: AbortController | null = null;

function setMode(mode: Mode): void {
  current?.abort();
  current = new AbortController();
  const { signal } = current;
  for (const b of document.querySelectorAll<HTMLButtonElement>(".modes button")) {
    b.setAttribute("aria-pressed", String(b.dataset.mode === mode));
  }
  writeStore(MODE_KEY, mode);
  const run = mode === "diario" ? startDaily : startRandom;
  run(signal).catch((err: unknown) => {
    if (!signal.aborted) status.textContent = err instanceof Error ? err.message : String(err);
  });
}

for (const b of document.querySelectorAll<HTMLButtonElement>(".modes button")) {
  b.addEventListener("click", () => setMode(b.dataset.mode as Mode));
}
newGameBtn.addEventListener("click", () => setMode("aleatorio"));

setMode(readStore<Mode>(MODE_KEY) === "aleatorio" ? "aleatorio" : "diario");
