import { inflateSync } from "node:zlib";

/**
 * How solid a see-through picture is, at most, and its average colour. Designs often use faint pictures as decoration,
 * and words can be read on top of those. Reads the two usual kinds of PNG that can be see-through: one with a list of
 * colours (the list alone is enough), and one with 8 bits for each of red, green, blue and alpha, not interlaced.
 * Null means "can't tell", and the picture then counts as solid.
 */
const SIGNATURE = "89504e470d0a1a0a";
const MOST_PIXELS = 4_000_000; // decorations are small; a larger picture isn't worth the time

export function pngTone(file: Buffer): { hex: string; alpha: number } | null {
  if (file.length < 33 || file.toString("hex", 0, 8) !== SIGNATURE) return null;
  const width = file.readUInt32BE(16);
  const height = file.readUInt32BE(20);
  const [depth, kind, , , interlaced] = file.subarray(24, 29);
  // A PNG is a row of named pieces.
  const pieces = new Map<string, Buffer[]>();
  for (let at = 8; at + 8 <= file.length; ) {
    const length = file.readUInt32BE(at);
    const name = file.toString("latin1", at + 4, at + 8);
    pieces.set(name, [...(pieces.get(name) ?? []), file.subarray(at + 8, at + 8 + length)]);
    at += length + 12;
  }
  if (kind === 3) return listed(pieces.get("PLTE")?.[0], pieces.get("tRNS")?.[0]);
  if (depth !== 8 || kind !== 6 || interlaced || !(width * height > 0) || width * height > MOST_PIXELS) return null;

  const row = width * 4;
  let data: Buffer;
  try {
    data = inflateSync(Buffer.concat(pieces.get("IDAT") ?? []), { maxOutputLength: (row + 1) * height });
  } catch {
    return null;
  }
  if (data.length !== (row + 1) * height) return null;

  const sum = [0, 0, 0];
  let seen = 0;
  let most = 0;
  let above: Uint8Array = new Uint8Array(row);
  for (let y = 0; y < height; y++) {
    const filter = data[y * (row + 1)];
    if (filter > 4) return null;
    const line = data.subarray(y * (row + 1) + 1, (y + 1) * (row + 1));
    for (let i = 0; i < row; i++) {
      // Each value is stored as its difference from its neighbours: left, up, and up-left.
      const left = i >= 4 ? line[i - 4] : 0;
      const up = above[i];
      const corner = i >= 4 ? above[i - 4] : 0;
      line[i] += filter === 1 ? left : filter === 2 ? up : filter === 3 ? (left + up) >> 1 : filter === 4 ? nearest(left, up, corner) : 0;
    }
    for (let i = 0; i < row; i += 4) {
      const alpha = line[i + 3];
      if (alpha > most) most = alpha;
      if (alpha === 0) continue;
      seen++;
      for (let c = 0; c < 3; c++) sum[c] += line[i + c];
    }
    above = line;
  }
  return tone(sum, seen, most);
}

const tone = (sum: number[], seen: number, most: number) => ({ hex: sum.map((c) => Math.round(c / (seen || 1)).toString(16).padStart(2, "0")).join("").toUpperCase(), alpha: most / 255 });

/** From the file's list of colours. A colour whose alpha isn't given is solid. */
function listed(colours: Buffer | undefined, alphas: Buffer | undefined) {
  if (!colours || !alphas) return null;
  const all = Array.from({ length: Math.floor(colours.length / 3) }, (_, i) => ({ rgb: [...colours.subarray(i * 3, i * 3 + 3)], alpha: alphas[i] ?? 255 })).filter((c) => c.alpha > 0);
  return tone([0, 1, 2].map((c) => all.reduce((sum, x) => sum + x.rgb[c], 0)), all.length, Math.max(0, ...all.map((c) => c.alpha)));
}

/** The neighbour closest to left + up - corner (the PNG standard's "Paeth" rule). */
function nearest(left: number, up: number, corner: number): number {
  const guess = left + up - corner;
  const [l, u, c] = [Math.abs(guess - left), Math.abs(guess - up), Math.abs(guess - corner)];
  return l <= u && l <= c ? left : u <= c ? up : corner;
}
