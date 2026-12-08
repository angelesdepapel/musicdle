/**
 * Familias de color para la categoría "color de la carátula".
 *
 * Comparar hex exactos no sirve para jugar (nadie adivina #3a2f1c), así que el hex se muestra
 * como muestra y lo que se compara es la familia: verde si coincide, amarillo si es vecina.
 */

export const COLOR_FAMILIES = [
  "negro",
  "gris",
  "blanco",
  "rojo",
  "naranja",
  "marrón",
  "amarillo",
  "verde",
  "cian",
  "azul",
  "morado",
  "rosa",
] as const;

export type ColorFamily = (typeof COLOR_FAMILIES)[number];

/** Familias que se consideran vecinas (la relación es simétrica). */
const NEIGHBORS: Record<ColorFamily, readonly ColorFamily[]> = {
  negro: ["gris"],
  gris: ["negro", "blanco"],
  blanco: ["gris"],
  rojo: ["naranja", "rosa", "marrón"],
  naranja: ["rojo", "amarillo", "marrón"],
  marrón: ["rojo", "naranja"],
  amarillo: ["naranja", "verde"],
  verde: ["amarillo", "cian"],
  cian: ["verde", "azul"],
  azul: ["cian", "morado"],
  morado: ["azul", "rosa"],
  rosa: ["morado", "rojo"],
};

export interface Hsl {
  /** 0–360 */
  h: number;
  /** 0–1 */
  s: number;
  /** 0–1 */
  l: number;
}

export function parseHex(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error(`color hex inválido: ${hex}`);
  const n = Number.parseInt(m[1]!, 16);
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

export function hexToHsl(hex: string): Hsl {
  const [r, g, b] = parseHex(hex).map((c) => c / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return { h, s, l };
}

export function colorFamily(hex: string): ColorFamily {
  const { h, s, l } = hexToHsl(hex);
  if (l < 0.12) return "negro";
  if (l > 0.9) return "blanco";
  if (s < 0.15) return l < 0.3 ? "negro" : l > 0.8 ? "blanco" : "gris";

  // Marrón: naranjos/amarillos oscuros o poco saturados.
  if (h >= 15 && h < 50 && (l < 0.4 || s < 0.35)) return "marrón";

  if (h < 15 || h >= 345) return l > 0.7 ? "rosa" : "rojo";
  if (h < 40) return "naranja";
  if (h < 68) return "amarillo";
  if (h < 165) return "verde";
  if (h < 200) return "cian";
  if (h < 260) return "azul";
  if (h < 300) return "morado";
  return "rosa";
}

export function areNeighborFamilies(a: ColorFamily, b: ColorFamily): boolean {
  return NEIGHBORS[a].includes(b);
}
