/**
 * Modo carátula: qué pedazo de la carátula se ve según los intentos fallidos.
 *
 * Se ve un cuadrado de lado `f` (fracción del lado de la carátula). Parte en 10 % y crece de
 * forma geométrica: con 10 fallos el lado es ~70 %, o sea, se ve la mitad del área. Con 14
 * fallos se ve entera. Al ganar se muestra entera.
 */

export const START_SIDE = 0.1;
/** Fallos con los que se ve la mitad del área (lado √½ ≈ 0,707). */
export const HALF_AT = 10;

export function visibleSide(failed: number): number {
  const half = Math.SQRT1_2;
  const f = START_SIDE * (half / START_SIDE) ** (failed / HALF_AT);
  return Math.min(1, f);
}

export interface Crop {
  /** Esquina superior izquierda y lado, todo en fracciones de la carátula (0–1). */
  x: number;
  y: number;
  side: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Ventana de lado `side` centrada en el punto de enfoque, corrida lo justo para no salirse
 * de la carátula. Así el zoom se aleja siempre desde el mismo detalle.
 */
export function cropAround(cx: number, cy: number, side: number): Crop {
  return {
    x: clamp(cx - side / 2, 0, 1 - side),
    y: clamp(cy - side / 2, 0, 1 - side),
    side,
  };
}

/** Punto de enfoque del día: lejos de los bordes (entre 20 % y 80 %). */
export function focusPoint(rand: () => number): { cx: number; cy: number } {
  return { cx: 0.2 + 0.6 * rand(), cy: 0.2 + 0.6 * rand() };
}

/** Las carátulas de Cover Art Archive vienen en 250 px; para el zoom se pide la de 500. */
export function largeCoverUrl(url: string): string {
  return url.replace(/\/front-250$/, "/front-500");
}
