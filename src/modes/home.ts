/** Pantalla de inicio: los tres modos y cómo va cada uno hoy. */
import { el } from "../ui/dom.ts";
import type { Ctx, Mode } from "./mode.ts";

export function mountHome(root: HTMLElement, ctx: Ctx, modes: readonly Mode[]): void {
  root.replaceChildren(
    el(
      "nav",
      { className: "modes" },
      ...modes.map((m) => {
        const p = m.progress(ctx);
        const a = el(
          "a",
          { className: `mode-card ${p === "terminado" ? "done" : ""}` },
          el("h2", { text: m.name }),
          el("p", { text: m.description }),
          el("span", { className: "mode-progress", text: p === "terminado" ? "Listo por hoy ✓" : p === "en curso" ? "En curso" : "Jugar" }),
        );
        a.href = `#${m.id}`;
        return a;
      }),
    ),
  );
}
