/** Small sums on colours. A colour is six hexadecimal digits without the "#", as PowerPoint writes them. */
const parts = (hex: string) => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
const toHex = (rgb: number[]) => rgb.map((c) => Math.round(Math.min(255, Math.max(0, c))).toString(16).padStart(2, "0")).join("").toUpperCase();

function brightness(hex: string): number {
  const [r, g, b] = parts(hex).map((c) => c / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The accessibility standard's contrast ratio, from 1 (the same) to 21 (black on white). Normal text needs 4.5. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [brightness(a), brightness(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** The first choice that can be read on the background, or else the one that is easiest to read. */
export function readable(background: string, choices: string[], needed = 4.5): string {
  return choices.find((c) => contrast(c, background) >= needed) ?? [...choices].sort((a, b) => contrast(b, background) - contrast(a, background))[0];
}

/** A blend of two colours: share 0 gives a, share 1 gives b. */
export const mix = (a: string, b: string, share: number) => toHex(parts(a).map((c, i) => c + (parts(b)[i] - c) * share));

/** The colour itself, or moved towards the ink just far enough for a chart bar to stand out from the page. */
export function visible(colour: string, page: string, ink: string): string {
  let c = colour;
  for (let share = 0.1; contrast(c, page) < 2.5 && share <= 1; share += 0.1) c = mix(colour, ink, share);
  return c;
}

/** PowerPoint's "lighter 40%" style of colour: multiply the lightness, then add to it. */
export function withLightness(hex: string, multiply: number, add: number): string {
  const [r, g, b] = parts(hex).map((c) => c / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  const h = d === 0 ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const light = Math.min(1, Math.max(0, l * multiply + add));
  const c = (1 - Math.abs(2 * light - 1)) * s;
  const x = c * (1 - Math.abs((h % 2) - 1));
  const m = light - c / 2;
  const rgb = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.floor(h) % 6];
  return toHex(rgb.map((v) => (v + m) * 255));
}
