/** Matter near the line of the flight in the dark ages, on a lattice of 1 Mpc: what flows past there as hydrogen at 21 cm (cloud/early-universe flight.py, dark_frame). In a worker. */
import { above } from '../../../universe/address/field';
import { DARK, TAN } from './flight';

/** Points along the line and across it, and the first of them. */
export const DARK_SIZE = [336, 112, 112] as const, DARK_AT = [4040, 24, 24] as const, LAYERS = 26;
export interface DarkMade { /** Density over `most`, 8 bits, across fastest. */ field: Int8Array<ArrayBuffer>; most: number; /** Spread of what one picture sums up, a frame each. */ spread: Float32Array<ArrayBuffer> }
/** Distance and weight of the layers a picture sums up, `gone` Mpc on. */
export function layersOf(gone: number): [number, number][] {
  return Array.from({ length: LAYERS }, (_, s) => { const q = gone / 6, d = 6 + 74 * ((s + 1 - (q - Math.floor(q))) / LAYERS) ** 1.3; return [d, Math.exp(-((d / 60) ** 2)) * Math.min(1, (d - 6) / 6)]; });
}
export function darkOf(seed: number): DarkMade {
  const [nx, n] = DARK_SIZE, all = new Float32Array(nx * n * n);
  for (let k = 0; k < nx / n; k++) { const p = above(seed, 9, [DARK_AT[0] + k * n, DARK_AT[1], DARK_AT[2]], n), d = p.data[0]!, s = p.scale[0]!, o = k * n ** 3; for (let i = 0; i < d.length; i++) all[o + i] = d[i]! * s; }
  let most = 0; for (const v of all) most = Math.max(most, Math.abs(v));
  const get = (x: number, y: number, z: number) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = x - i, b = y - j, c = z - k, o = (i * n + j) * n + k, l = (q: number) => all[q]! + (all[q + 1]! - all[q]!) * c, u = l(o) + (l(o + n) - l(o)) * b, w = l(o + n * n) + (l(o + n * n + n) - l(o + n * n)) * b; return u + (w - u) * a; };
  const W = 64, H = 36, spread = Float32Array.from({ length: DARK }, (_, i) => {
    const gone = 230 * i / DARK, layers = layersOf(gone); let s = 0, s2 = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = (2 * (x + .5) / W - 1) * TAN, v = (1 - 2 * (y + .5) / H) * TAN * H / W; let sum = 0; for (const [d, w] of layers) sum += w * get(gone + d, 80 + u * d - DARK_AT[1], 80 + v * d - DARK_AT[2]); s += sum; s2 += sum * sum; }
    return Math.sqrt(Math.max(0, s2 / (W * H) - (s / (W * H)) ** 2));
  });
  return { field: Int8Array.from(all, v => Math.round(v / most * 127)), most, spread };
}
