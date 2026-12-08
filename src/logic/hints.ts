import type { Category } from "./compare.ts";

/**
 * Pistas: cada una regala el valor de una categoría del disco secreto, elegida por el jugador.
 * Se desbloquean tras cierta cantidad de intentos fallidos.
 */
export const HINT_UNLOCKS = [3, 6, 9] as const;

/** Cuántas pistas tiene disponibles (desbloqueadas y no usadas). */
export function availableHints(failedGuesses: number, used: readonly Category[]): number {
  const unlocked = HINT_UNLOCKS.filter((n) => failedGuesses >= n).length;
  return Math.max(0, unlocked - used.length);
}

/** Intentos fallidos que faltan para la próxima pista; null si ya se desbloquearon todas. */
export function guessesToNextHint(failedGuesses: number): number | null {
  const next = HINT_UNLOCKS.find((n) => failedGuesses < n);
  return next === undefined ? null : next - failedGuesses;
}
