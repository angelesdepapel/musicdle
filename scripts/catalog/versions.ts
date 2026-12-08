/** Versiones (ediciones) de un master de Discogs. */

export interface DgVersion {
  id: number;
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
