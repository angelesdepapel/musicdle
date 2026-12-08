/** Color predominante de un JPEG (carátulas de Cover Art Archive o Discogs). */
import jpeg from "jpeg-js";
import { dominantColor } from "../../src/logic/dominant.ts";

export function dominantColorOfJpeg(bytes: Uint8Array): string | null {
  try {
    const img = jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 64 });
    return dominantColor(img.data);
  } catch {
    return null;
  }
}
