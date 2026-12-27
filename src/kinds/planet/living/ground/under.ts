/** The land under the clouds, at the clouds' own grain: the same sheets that make the ground (relief.ts), kept in tiles by the worker. Made once for a place; the clock does not touch it. */
import { CELLS, faceOf, texelM } from '../../../../core/math/cube';
import { clamp } from '../../../../makers/land/noise';
import type { V3 } from '../../../../core/light/sunlight';
import { livingSheet, type Living } from './relief';

const SIDE = 32, MOST = 3000;
export class LandUnder {
  private readonly tiles = new Map<string, Float32Array>();
  /** Points of ground worked out so far: what this costs. */
  made = 0;
  get radiusKm() { return this.w.radiusM / 1e3; }
  constructor(private readonly w: Living) {}
  /** Height over the sea, km, as ground of this grain has it: hills smaller than a texel are not in it. */
  height(d: V3, texelKm: number): number {
    const level = clamp(Math.round(Math.log2(texelM(this.w.radiusM, 0) / (1e3 * texelKm))), 0, 14), { face, u, v } = faceOf(d), m = CELLS / 2 * 2 ** level, most = 2 * m - 1e-6;
    const x = clamp((u + 1) * m, 0, most), y = clamp((v + 1) * m, 0, most), i = Math.floor(x / SIDE), j = Math.floor(y / SIDE), t = this.tile(face, level, i, j), a = x - i * SIDE, b = y - j * SIDE, c = Math.floor(a), e = Math.floor(b), p = a - c, q = b - e, o = e * (SIDE + 1) + c;
    return 1e-3 * ((t[o]! * (1 - p) + t[o + 1]! * p) * (1 - q) + (t[o + SIDE + 1]! * (1 - p) + t[o + SIDE + 2]! * p) * q);
  }
  private tile(face: number, level: number, i: number, j: number): Float32Array {
    const key = `${face}/${level}/${i}/${j}`, had = this.tiles.get(key); if (had) return had;
    const n = SIDE + 1, h = Float32Array.from(livingSheet(this.w, face, level, i * SIDE, j * SIDE, n, n).h); this.made += n * n;
    this.tiles.set(key, h); if (this.tiles.size > MOST) this.tiles.delete(this.tiles.keys().next().value!);
    return h;
  }
}
