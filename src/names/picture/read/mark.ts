import { drawTile } from '../tile';
import { busyness, strengthC, strengthY } from './eye';

/** The hidden tile as pixels: `period` need not be whole; `side` is the drawing's own size. */
export interface Pattern { period: number; side: number; data: Float32Array; /** Drawing's column (and row) for each pixel of the picture. */ at: Uint16Array }
export function pattern(s: { re: Float32Array; im: Float32Array }, w: number, h: number): Pattern {
  const period = tileSize(w, h), side = Math.ceil(period), at = new Uint16Array(Math.max(w, h));
  for (let i = 0; i < at.length; i++) at[i] = Math.min(side - 1, Math.floor((i + .5) % period / period * side));
  return { period, side, data: drawTile(s, side), at };
}

/** Tiles along the side of a square as large as the picture. Fixed, so that a picture that was only scaled and packed again tells
 *  its grid by its size alone. Small pictures get larger ones, or the waves would be too short to last. */
export const TILES = [5, 3] as const, SMALL = 950;
export const tileSize = (w: number, h: number) => { const g = Math.sqrt(w * h); return Math.min(2000, g / TILES[g < SMALL ? 1 : 0]); };

/** Ordered thresholds with little low-frequency content (interleaved gradient noise, Jimenez 2014), 0 to 1. */
const DITHER = 128;
const dither = Float32Array.from({ length: DITHER * DITHER }, (_, i) => {
  const v = 52.9829189 * ((.06711056 * (i % DITHER) + .00583715 * (i / DITHER | 0)) % 1);
  return v - Math.floor(v);
});

/** Lays a tile over the colours of a picture, in place. Alpha is left alone. `strength` 1 is meant to be just out of sight. */
export function markColours(px: Uint8ClampedArray | Uint8Array, w: number, h: number, t0: Pattern, strength = 1) {
  const { side, data: tile, at } = t0;
  // Brightness and fine contrast in cells of 4 x 4.
  const W = Math.ceil(w / 4), H = Math.ceil(h / 4), mean = new Float32Array(W * H), inside = new Float32Array(W * H);
  for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) {
    const y1 = Math.min(h, Y * 4 + 4), x1 = Math.min(w, X * 4 + 4);
    let s = 0, ss = 0, n = 0;
    for (let y = Y * 4; y < y1; y++) for (let x = X * 4, i = (y * w + x) * 4; x < x1; x++, i += 4) {
      const v = px[i]! * 54 + px[i + 1]! * 183 + px[i + 2]! * 19 >> 4;   // sixteenths of a level
      s += v; ss += v * v; n++;
    }
    s /= n; mean[Y * W + X] = s / 16; inside[Y * W + X] = Math.max(0, ss / n - s * s) / 256;
  }
  const busy = busyness(mean, W, H, Math.max(2, Math.round(t0.period / 64)), inside);
  const gy = new Float32Array(W * H), gc = new Float32Array(W * H);
  for (let i = 0; i < gy.length; i++) { gy[i] = strength * strengthY(mean[i]!, busy[i]!); gc[i] = strength * strengthC(mean[i]!, busy[i]!); }
  const rowY = new Float32Array(W + 1), rowC = new Float32Array(W + 1);
  for (let y = 0; y < h; y++) {
    const fy = Math.max(0, Math.min(H - 1, (y - 1.5) / 4)), a = fy | 0, b = Math.min(H - 1, a + 1), t = fy - a;
    for (let X = 0; X < W; X++) {
      rowY[X] = gy[a * W + X]! * (1 - t) + gy[b * W + X]! * t; rowC[X] = gc[a * W + X]! * (1 - t) + gc[b * W + X]! * t;
    }
    rowY[W] = rowY[W - 1]!; rowC[W] = rowC[W - 1]!;
    const o = at[y]! * side, d = (y % DITHER) * DITHER;
    for (let x = 0, i = y * w * 4; x < w; x++, i += 4) {
      const c = x >> 2, u = (x & 3) * .25, v = tile[o + at[x]!]!;
      const m = v * (rowY[c]! + (rowY[c + 1]! - rowY[c]!) * u), n = v * (rowC[c]! + (rowC[c + 1]! - rowC[c]!) * u);
      const e = dither[d + (x & DITHER - 1)]!;
      const r = px[i]! + m + e, g = px[i + 1]! + m - .344 * n + e, l = px[i + 2]! + m + 1.772 * n + e;
      px[i] = r < 0 ? 0 : r > 255 ? 255 : r | 0; px[i + 1] = g < 0 ? 0 : g > 255 ? 255 : g | 0; px[i + 2] = l < 0 ? 0 : l > 255 ? 255 : l | 0;
    }
  }
}
