import { newMapSample } from '../scene/deformation';
import { f32ToF16Bits } from '../types';
import type { CarriedField, CarrySource } from './carried';
import { vtLocal } from './placement';

export const CARRY_CHANNELS = 13;

// source: trilinear sampling has its cell edge at half a texel and the next centre at one texel.
function inTexel(distance: number) {
  const t = Math.min(1, Math.max(0, 2 * distance - 1));
  return 1 - t * t * (3 - 2 * t);
}

export function packCarried(level: number, h: number, held: Float64Array[], bricks: Map<number, number>,
  cells: number[], given: number, starsGiven: number, src: CarrySource, N: number): CarriedField {
  const S = N + 2, n = held.length, block = S * S * S * 4;
  let laid = 0, single = 0, starsLaid = 0;
  const sample = newMapSample();
  const made = held.map((t, b) => {
    const out = new Float32Array(N * N * N * 8);
    for (let i = 0; i < N * N * N; i++) {
      const o = CARRY_CHANNELS * i, g = t[o]!, to = 8 * i;
      let one = 0;
      if (g > 0) {
        const x = t[o + 1]! / g, y = t[o + 2]! / g, z = t[o + 3]! / g;
        const spread = Math.sqrt(Math.max(0, t[o + 4]! / g - x * x - y * y - z * z)) / h;
        // source: circular variance of unit normals is 1 - |mean(n)|. Opposite faces of a fold cancel.
        const coherence = Math.hypot(t[o + 10]!, t[o + 11]!, t[o + 12]!) / g;
        one = Math.min(1, coherence) * inTexel(spread);
        if (one) {
          src.map.map(x, y, z, false, sample, true, 'gas', 0);
          const p = vtLocal(src.place, ...sample.x);
          const dx = p[0] / h - (cells[3 * b]! * N + i % N + .5);
          const dy = p[1] / h - (cells[3 * b + 1]! * N + Math.floor(i / N) % N + .5);
          const dz = p[2] / h - (cells[3 * b + 2]! * N + Math.floor(i / (N * N)) + .5);
          one *= inTexel(Math.hypot(dx, dy, dz));
        }
        const thin = t[o + 5]! / g;
        out[to] = x * one; out[to + 1] = y * one; out[to + 2] = z * one; out[to + 3] = one;
        out[to + 4] = thin * one;
        out[to + 7] = one * t[o + 9]! / g;
      }
      const stars = t[o + 8]!, gone = t[o + 6]!;
      out[to + 5] = (1 - one) * t[o + 7]!;
      out[to + 6] = (1 - one) * stars + gone;
      starsLaid += stars + gone;
      laid += t[o + 7]!;
      single += t[o + 7]! * one;
    }
    return out;
  });
  const texels = new Uint16Array(n * 2 * block), one = f32ToF16Bits;
  const lo: [number, number, number] = [Infinity, Infinity, Infinity], hi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let b = 0; b < n; b++) {
    const c = [cells[3 * b]!, cells[3 * b + 1]!, cells[3 * b + 2]!];
    c.forEach((x, k) => { lo[k] = Math.min(lo[k]!, x * N * h); hi[k] = Math.max(hi[k]!, (x + 1) * N * h); });
    for (let z = 0; z < S; z++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = x - 1, v = y - 1, w = z - 1, bx = u < 0 ? -1 : u >= N ? 1 : 0, by = v < 0 ? -1 : v >= N ? 1 : 0, bz = w < 0 ? -1 : w >= N ? 1 : 0;
      const from = bx || by || bz ? bricks.get(((c[0]! + bx + 1024) * 2048 + c[1]! + by + 1024) * 2048 + c[2]! + bz + 1024) : b;
      if (from === undefined) continue;
      const o = 8 * (u - N * bx + N * (v - N * by + N * (w - N * bz))), m = made[from]!, to = 4 * (x + S * (y + S * z));
      for (let k = 0; k < 4; k++) { texels[2 * block * b + to + k] = one(m[o + k]!); texels[2 * block * b + block + to + k] = one(m[o + 4 + k]!); }
    }
  }
  return { given, level, edge: N * h, left: 1, starsStay: false, born: false, cells: Int32Array.from(cells), texels, lo, hi, kept: given ? laid * h ** 3 / given : 0,
    starsKept: starsGiven ? starsLaid * h ** 3 / starsGiven : 0, single: laid ? single / laid : 0 };
}
