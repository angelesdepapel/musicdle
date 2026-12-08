/** Versiones (ediciones) de un master de Discogs. */

export interface DgVersion {
  id: number;
  title?: string;
  /** "CD, Album, Remastered, Deluxe Edition", "LP, Album, Reissue"... */
  format?: string;
  /** "2009", "2009-09-09" o "0"/"" si no se sabe. */
  released?: string;
  stats?: { community?: { in_collection?: number } };
}

/** La edición que más gente tiene en su colección; null si no hay versiones. */
export function mostCollectedVersion(versions: readonly DgVersion[]): number | null {
  let best: DgVersion | null = null;
  for (const v of versions) {
    if (!best || (v.stats?.community?.in_collection ?? 0) > (best.stats?.community?.in_collection ?? 0)) best = v;
  }
  return best?.id ?? null;
}

/** Palabras que marcan una edición especial en el formato o el título de una versión. */
const SPECIAL = /\b(deluxe|expanded|anniversary|remaster(ed)?|special edition|legacy edition|collector'?s edition)\b/i;

export function isSpecialEdition(v: DgVersion): boolean {
  return SPECIAL.test(`${v.format ?? ""} ${v.title ?? ""}`);
}

/**
 * Reediciones especiales: deluxe, expandidas, de aniversario o remasters, contadas por año.
 * Un remaster que sale el mismo año en CD, vinilo y en cinco países cuenta como una sola.
 * Las que no tienen fecha cuentan juntas como una.
 */
export function specialEditions(versions: readonly DgVersion[]): number {
  const years = new Set<string>();
  for (const v of versions) {
    if (!isSpecialEdition(v)) continue;
    const y = (v.released ?? "").slice(0, 4);
    years.add(/^\d{4}$/.test(y) && y !== "0000" ? y : "sin fecha");
  }
  return years.size;
}
