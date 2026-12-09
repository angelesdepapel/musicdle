/** Campo de búsqueda con autocompletado de discos (combobox accesible con teclado). */
import type { Album } from "../types.ts";
import { search } from "../logic/search.ts";
import { el } from "./dom.ts";

export interface Combo {
  root: HTMLElement;
  input: HTMLInputElement;
  /** Deshabilita el campo con un texto (p. ej. "Vuelve mañana"). */
  finish(placeholder: string): void;
}

export function combo(opts: {
  albums: readonly Album[];
  /** Discos que no se ofrecen (ya intentados). */
  exclude: () => ReadonlySet<string>;
  /** Devuelve false si por ahora no acepta (p. ej. mientras se revela una fila). */
  onPick: (a: Album) => boolean | void;
  placeholder?: string;
}): Combo {
  const input = el("input", { className: "guess-input" });
  input.type = "text";
  input.autocomplete = "off";
  input.spellcheck = false;
  input.placeholder = opts.placeholder ?? "Escribe un disco o artista…";
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-expanded", "false");
  input.setAttribute("aria-controls", "suggestions");
  input.setAttribute("aria-autocomplete", "list");
  const list = el("ul", { className: "suggestions" });
  list.id = "suggestions";
  list.setAttribute("role", "listbox");
  list.hidden = true;

  let suggestions: Album[] = [];
  let selected = -1;

  function close(): void {
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    selected = -1;
  }

  function pick(a: Album): void {
    if (opts.onPick(a) === false) return;
    input.value = "";
    suggestions = [];
    close();
  }

  function render(): void {
    if (suggestions.length === 0) {
      close();
      return;
    }
    list.replaceChildren(
      ...suggestions.map((a, i) => {
        const li = el("li", {}, el("span", { text: a.title }), el("span", { className: "artist", text: `${a.artist} · ${a.year}` }));
        li.id = `sug-${i}`;
        li.setAttribute("role", "option");
        li.setAttribute("aria-selected", String(i === selected));
        li.addEventListener("mousedown", (ev) => {
          ev.preventDefault(); // que no se pierda el foco antes del click
          pick(a);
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

  input.addEventListener("input", () => {
    suggestions = search(opts.albums, input.value, opts.exclude());
    selected = suggestions.length > 0 ? 0 : -1;
    render();
  });

  input.addEventListener("keydown", (ev) => {
    if (ev.key === "ArrowDown" && suggestions.length > 0) {
      ev.preventDefault();
      selected = (selected + 1) % suggestions.length;
      render();
    } else if (ev.key === "ArrowUp" && suggestions.length > 0) {
      ev.preventDefault();
      selected = (selected - 1 + suggestions.length) % suggestions.length;
      render();
    } else if (ev.key === "Enter") {
      ev.preventDefault();
      const a = suggestions[selected];
      if (a) pick(a);
    } else if (ev.key === "Escape") {
      close();
    }
  });
  input.addEventListener("blur", close);

  return {
    root: el("div", { className: "combo" }, input, list),
    input,
    finish(placeholder: string) {
      close();
      input.disabled = true;
      input.placeholder = placeholder;
    },
  };
}
