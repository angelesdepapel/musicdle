/** Modo cadena: cada respuesta correcta pasa a ser la base de la siguiente pregunta. */
import type { Album } from "../types.ts";
import { LIVES, nextQuestion, type Question, questionText, satisfies, whyNot } from "../logic/chain.ts";
import { albumForDay, dayNumber, MODE_SEEDS, mulberry32 } from "../logic/daily.ts";
import { albumCard } from "../ui/album.ts";
import { combo } from "../ui/combo.ts";
import { button, el, plural, shareButton } from "../ui/dom.ts";
import { isObject, isStringArray, load, save } from "../ui/storage.ts";
import type { Ctx, Mode } from "./mode.ts";

interface SavedDay {
  /** Discos de la cadena; el primero es el disco base del día. */
  chain: string[];
  /** questions[i] es la pregunta sobre chain[i]; la última es la actual. */
  questions: Question[];
  lives: number;
  /** Fin sin vidas o sin más preguntas posibles. */
  over: boolean;
}

const key = (dateKey: string) => `musicdle:cadena:${dateKey}`;

function isSaved(v: unknown): v is SavedDay {
  return (
    isObject(v) &&
    isStringArray(v.chain) &&
    Array.isArray(v.questions) &&
    v.questions.every((q) => isObject(q) && typeof q.kind === "string") &&
    typeof v.lives === "number" &&
    typeof v.over === "boolean"
  );
}

const baseOf = (ctx: Ctx) => albumForDay(ctx.albums, ctx.dateKey, MODE_SEEDS.cadena);

function loadDay(ctx: Ctx): SavedDay {
  const fresh: SavedDay = { chain: [baseOf(ctx).id], questions: [], lives: LIVES, over: false };
  const s = load<SavedDay>(key(ctx.dateKey), fresh, isSaved);
  // Si el catálogo cambió y falta algún disco guardado, se parte de nuevo.
  return s.chain.length > 0 && s.chain.every((id) => ctx.byId.has(id)) ? s : fresh;
}

export const chain: Mode = {
  id: "cadena",
  name: "Cadena",
  description: "Parte de un disco y responde: uno del mismo año, otro del mismo artista, uno 2 años más antiguo… Cada respuesta es la base de la siguiente. Tienes 3 vidas.",
  progress(ctx) {
    const s = loadDay(ctx);
    if (s.over) return "terminado";
    return s.chain.length > 1 || s.lives < LIVES ? "en curso" : "nuevo";
  },
  mount(root, ctx) {
    const { albums, byId, dateKey } = ctx;
    const state = loadDay(ctx);
    const steps = () => state.chain.length - 1;
    const base = () => byId.get(state.chain[state.chain.length - 1]!)!;
    const current = () => state.questions[state.chain.length - 1] ?? null;

    /** Azar reproducible por día, paso y vidas (saltar una pregunta da otra distinta). */
    const randFor = () => mulberry32(MODE_SEEDS.cadena ^ (dayNumber(dateKey) * 7919 + steps() * 104_729 + state.lives * 31));

    /** Asegura que haya pregunta para la base actual; si no queda ninguna posible, termina. */
    function ensureQuestion(previous: Question | null): void {
      if (state.over || current()) return;
      const q = nextQuestion(base(), albums, new Set(state.chain), previous, randFor());
      if (q) state.questions[state.chain.length - 1] = q;
      else state.over = true;
    }

    const lives = el("span", { className: "lives" });
    const count = el("span", { className: "chain-count" });
    const question = el("h2", { className: "question" });
    const baseBox = el("div", { className: "chain-base" });
    const status = el("p", { className: "status" });
    status.setAttribute("aria-live", "polite");
    const input = combo({
      albums,
      exclude: () => new Set(state.chain),
      onPick: submit,
    });
    const skip = button("Saltar pregunta (cuesta una vida)", () => {
      if (state.over) return;
      const prev = current();
      loseLife();
      if (!state.over) {
        state.questions.length = state.chain.length - 1;
        ensureQuestion(prev);
      }
      status.textContent = "Pregunta saltada.";
      save(key(dateKey), state);
      render();
    }, "skip");
    const endBox = el("section", { className: "win" });
    const history = el("ol", { className: "chain-history" });

    const playBox = el(
      "section",
      { className: "chain-play" },
      el("div", { className: "chain-head" }, lives, count),
      el("p", { className: "chain-label", text: "Disco base" }),
      baseBox,
      question,
      el("div", { className: "guess" }, input.root, status),
      skip,
    );
    root.replaceChildren(playBox, endBox, history);

    function loseLife(): void {
      state.lives = Math.max(0, state.lives - 1);
      if (state.lives === 0) state.over = true;
    }

    function shareText(): string {
      return `Musicdle cadena ${dateKey} · ${plural(steps(), "eslabón", "eslabones")}\n${"⬜".repeat(steps())}${"🟥".repeat(LIVES - state.lives)}`;
    }

    function render(): void {
      lives.textContent = "♥".repeat(state.lives) + "♡".repeat(LIVES - state.lives);
      lives.setAttribute("aria-label", plural(state.lives, "vida"));
      count.textContent = `cadena: ${steps()}`;
      baseBox.replaceChildren(albumCard(base()));
      const q = current();
      question.textContent = q ? questionText(q) : "";

      playBox.hidden = state.over;
      endBox.hidden = !state.over;
      if (state.over) {
        input.finish("Vuelve mañana por otra cadena");
        const why = state.lives === 0 ? "Se acabaron las vidas." : "No quedan preguntas posibles para este disco. ¡Cadena completa!";
        endBox.replaceChildren(
          el("h2", { text: `Cadena de ${plural(steps(), "eslabón", "eslabones")}` }),
          el("p", { text: why }),
          shareButton(shareText),
        );
      }

      // Historial: base → (pregunta) → respuesta…
      history.replaceChildren(
        ...state.chain.map((id, i) => {
          const a = byId.get(id)!;
          const li = el("li", {}, el("span", { className: "title", text: a.title }), el("span", { className: "artist", text: ` · ${a.artist} · ${a.year}` }));
          const q = state.questions[i - 1];
          if (i > 0 && q) li.prepend(el("span", { className: "via", text: `${questionText(q)} → ` }));
          return li;
        }),
      );
    }

    function submit(a: Album): boolean {
      const q = current();
      if (state.over || !q) return false;
      if (state.chain.includes(a.id)) {
        status.textContent = `${a.title} ya está en la cadena.`;
        return true;
      }
      if (satisfies(q, base(), a)) {
        state.chain.push(a.id);
        ensureQuestion(q);
        status.textContent = `¡Bien! ${a.title} es la nueva base.`;
      } else {
        loseLife();
        status.textContent = `${a.title} no sirve: ${whyNot(q, a)}.`;
      }
      save(key(dateKey), state);
      render();
      return true;
    }

    ensureQuestion(null);
    save(key(dateKey), state);
    render();
    if (!state.over) input.input.focus();
  },
};
