import { latticeWeather } from '../../../../core/random/lattice.twin';

// source: Perlin 2002, Improving Noise, the fifth-degree blend; OURS, sixteen cells a side that join at every border, four patterns that know nothing of each other, kept once and looked up instead of made for every ray
export const GRAIN_CELLS = 16, GRAIN_TEXELS = 64, GRAIN_PATTERNS = 4;
const SEED = 733, WORD = 2 ** 32;

let kept: Int8Array<ArrayBuffer> | undefined;
export function shoreGrainTile(): Int8Array<ArrayBuffer> {
  if (kept) return kept;
  const cells = GRAIN_CELLS, side = GRAIN_TEXELS, step = side / cells;
  const knots = Float32Array.from({ length: GRAIN_PATTERNS * cells ** 3 }, (_, i) => 2 * latticeWeather(i, i >>> 5, i >>> 10, SEED) / WORD - 1);
  const blend = Float32Array.from({ length: step }, (_, i) => { const t = i / step; return t * t * t * (t * (6 * t - 15) + 10); });
  const tile = new Int8Array(GRAIN_PATTERNS * side ** 3);
  const knot = (x: number, y: number, z: number, pattern: number) => knots[GRAIN_PATTERNS * ((z % cells) * cells * cells + (y % cells) * cells + x % cells) + pattern]!;
  for (let z = 0, at = 0; z < side; z++) for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) for (let pattern = 0; pattern < GRAIN_PATTERNS; pattern++, at++) {
    const a = Math.floor(x / step), b = Math.floor(y / step), c = Math.floor(z / step), u = blend[x % step]!, v = blend[y % step]!, w = blend[z % step]!;
    const along = (q: number, r: number) => knot(a, q, r, pattern) * (1 - u) + knot(a + 1, q, r, pattern) * u;
    const over = (r: number) => along(b, r) * (1 - v) + along(b + 1, r) * v;
    tile[at] = Math.round(127 * (over(c) * (1 - w) + over(c + 1) * w));
  }
  return kept = tile;
}
