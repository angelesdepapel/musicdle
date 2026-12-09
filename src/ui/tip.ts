/**
 * Tooltip de las categorías: un solo elemento flotante (position: fixed) para que no lo
 * recorte el scroll de la tabla.
 */
import { el } from "./dom.ts";

let tip: HTMLDivElement | null = null;

function tipElement(): HTMLDivElement {
  if (tip) return tip;
  tip = el("div", { className: "tip" });
  tip.id = "tip";
  tip.setAttribute("role", "tooltip");
  tip.hidden = true;
  document.body.append(tip);
  // Al hacer scroll quedaría flotando lejos de su encabezado.
  window.addEventListener("scroll", () => (tip!.hidden = true), { capture: true, passive: true });
  return tip;
}

export function hideTip(): void {
  if (tip) tip.hidden = true;
}

export function withTip(target: HTMLElement, text: string): void {
  const t = tipElement();
  if (!target.matches("button")) target.tabIndex = 0;
  target.setAttribute("aria-describedby", "tip");
  const show = () => {
    t.textContent = text;
    t.hidden = false;
    const r = target.getBoundingClientRect();
    const w = t.offsetWidth;
    t.style.left = `${Math.max(8, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 8))}px`;
    // Debajo del elemento; si no cabe, arriba.
    const below = r.bottom + 6;
    t.style.top = `${below + t.offsetHeight > window.innerHeight ? r.top - t.offsetHeight - 6 : below}px`;
  };
  target.addEventListener("mouseenter", show);
  target.addEventListener("focus", show);
  target.addEventListener("mouseleave", hideTip);
  target.addEventListener("blur", hideTip);
}
