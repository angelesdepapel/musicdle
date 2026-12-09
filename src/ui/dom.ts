/** Ayudas mínimas para armar DOM sin framework. */

export function el<K extends keyof HTMLElementTagNameMap>(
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

export function button(text: string, onClick: () => void, className?: string): HTMLButtonElement {
  const b = el("button", { text, className });
  b.type = "button";
  b.addEventListener("click", onClick);
  return b;
}

export const plural = (n: number, s: string, p = `${s}s`) => `${n} ${n === 1 ? s : p}`;

/** Botón "Copiar resultado" para compartir. */
export function shareButton(text: () => string): HTMLButtonElement {
  const b = button("Copiar resultado", async () => {
    try {
      await navigator.clipboard.writeText(text());
      b.textContent = "Copiado";
    } catch {
      b.textContent = "No se pudo copiar";
    }
  });
  return b;
}

export const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
