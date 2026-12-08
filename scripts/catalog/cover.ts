/**
 * Color predominante de una carátula.
 *
 * Como el juego compara familias de color, primero se busca la familia con más píxeles y luego,
 * dentro de ella, el tono más frecuente (cuantizado a 4 bits por canal) y se promedian sus píxeles.
 * Así el hex mostrado siempre cae en la familia que se compara.
 */
import jpeg from "jpeg-js";
import { type ColorFamily, colorFamily } from "../../src/logic/color.ts";

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export function toHex({ r, g, b }: Rgb): string {
  return `#${[r, g, b].map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`;
}

/** Recibe los píxeles RGBA (como entrega jpeg-js) y devuelve el hex predominante. */
export function dominantColor(rgba: Uint8Array, step = 2): string {
  const byFamily = new Map<ColorFamily, Map<number, { n: number; r: number; g: number; b: number }>>();
  const familyCount = new Map<ColorFamily, number>();
  const famCache = new Map<number, ColorFamily>();

  // `step` salta píxeles: 250×250 da de sobra con 1 de cada 2.
  for (let i = 0; i + 3 < rgba.length; i += 4 * step) {
    const r = rgba[i]!;
    const g = rgba[i + 1]!;
    const b = rgba[i + 2]!;
    const bin = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    let fam = famCache.get(bin);
    if (!fam) {
      // Clasifica por el centro del bin: barato y estable.
      fam = colorFamily(toHex({ r: (r & 0xf0) + 8, g: (g & 0xf0) + 8, b: (b & 0xf0) + 8 }));
      famCache.set(bin, fam);
    }
    familyCount.set(fam, (familyCount.get(fam) ?? 0) + 1);
    let bins = byFamily.get(fam);
    if (!bins) byFamily.set(fam, (bins = new Map()));
    const acc = bins.get(bin) ?? { n: 0, r: 0, g: 0, b: 0 };
    acc.n++;
    acc.r += r;
    acc.g += g;
    acc.b += b;
    bins.set(bin, acc);
  }

  const topFamily = [...familyCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!topFamily) return "#000000";
  const topBin = [...byFamily.get(topFamily)!.values()].sort((a, b) => b.n - a.n)[0]!;
  return toHex({ r: topBin.r / topBin.n, g: topBin.g / topBin.n, b: topBin.b / topBin.n });
}

export function dominantColorOfJpeg(bytes: Uint8Array): string | null {
  try {
    const img = jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 64 });
    return dominantColor(img.data);
  } catch {
    return null;
  }
}
