/**
 * Far galaxies narrower than a pixel, as records of the pass of points (tile-cull-count.wgsl, family 4). The records hang on the list, the bands and the frame of the scene;
 * a turn of the camera changes nothing, a step or another lens only the weights. Larger ones are the sky's rows (sky.ts skyTable), with what is left of the weight.
 */
import { packHalf2x16AsU32, packPopulationBits, packSourceFlags, POINT_WORDS as STRIDE, POINT_PRECISE, SourceArchetype, SourceComponent, PointWord as Word } from '../../makers/galaxy/types';
import type { Vec3 } from '../../universe/interface';
import { coloursOf, dimming, halfLight, type Seen } from '../../universe/sky';

/** Emitter family of a far galaxy (tile-cull-count.wgsl FAMILY_GALAXY), and the mark by which it alone is let through where nothing of the scene is drawn (renderer.ts, provenance). */
export const FAMILY_GALAXY = 4, OF_THE_SKY = 1;
/** So many can be points at once. */
export const MOST_POINTS = 65536;
/** Half-light radius in pixels up to which a galaxy is a point alone, and from which it is a row alone. */
export const POINT_PX = [0.35, 0.7] as const;
/** Share of a galaxy's light that is drawn as a point: `half` its half-light radius, kpc, at a way of `mpc`; `focal` in pixels. */
export function asPoint(half: number, mpc: number, focal: number): number {
  const t = Math.min(1, Math.max(0, (half * focal / (1000 * mpc) - POINT_PX[0]) / (POINT_PX[1] - POINT_PX[0])));
  return 1 - t * t * (3 - 2 * t);
}

export interface PointFrame {
  /** Rows of the scene's axes in the axes of the universe, the scene's own middle, Mpc from the list's zero, and Mpc in one of its units. */
  axes: readonly [Vec3, Vec3, Vec3]; middle: Vec3; unitMpc: number;
  /** Square of the way at which the pass counts light as it stands, scene units: sourceArea times focal^2 (scene/units.ts renderGrid). */ reach2: number;
}
/** A record a galaxy, its light in the picture's three channels. The pass thins it by the square of the way, so it is given here as it would be at `reach2`. */
export function pointRecords(list: readonly Seen[], waves: readonly number[], f: PointFrame, count = Math.min(list.length, MOST_POINTS)): Float32Array<ArrayBuffer> {
  const out = new Float32Array(count * STRIDE), words = new Uint32Array(out.buffer), key = waves.join();
  const meta = packPopulationBits(0, SourceComponent.HALO, OF_THE_SKY, packSourceFlags({ archetype: SourceArchetype.POINT_STAR, emitterFamily: FAMILY_GALAXY }));
  for (let i = 0; i < count; i++) {
    const s = list[i]!, o = i * STRIDE, u = [0, 1, 2].map(a => s.at[a]! - f.middle[a]!);
    f.axes.forEach((a, k) => { const x = (a[0] * u[0]! + a[1] * u[1]! + a[2] * u[2]!) / f.unitMpc; out[o + Word.pos + k] = x; out[o + Word.reference + k] = x - Math.fround(x); });
    words[o + Word.meta] = meta | POINT_PRECISE;
    const { all, most } = coloursOf(s, waves, key), light = most * dimming(f.unitMpc, s.z) / f.reach2;
    out[o + Word.log_amp] = light > 0 ? light > 20 ? light : light < 1e-6 ? Math.log(light) + light / 2 : Math.log(Math.expm1(light)) : -22;
    const [r, g, b] = all.map(x => most > 0 ? Math.max(0, x) / most : 0) as Vec3;
    words[o + Word.spec01] = packHalf2x16AsU32(r, g); words[o + Word.spec23] = packHalf2x16AsU32(b, 0);
  }
  return out;
}
/** Weights of the points, and in `rows` what is left for the sky's rows, in `size` the half-light radius in pixels. `eye`: Mpc from the list's zero. */
export function shares(list: readonly Seen[], fade: ArrayLike<number> | null, hidden: ReadonlySet<string>, eye: Vec3, focal: number, points = MOST_POINTS): { points: Float32Array<ArrayBuffer>; rows: Float32Array<ArrayBuffer>; size: Float32Array<ArrayBuffer> } {
  const n = list.length, out = new Float32Array(Math.min(n, points)), rows = new Float32Array(n), size = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const s = list[i]!, whole = hidden.has(s.key) ? 0 : (fade ? fade[i]! : s.fade), x = s.at[0] - eye[0], y = s.at[1] - eye[1], z = s.at[2] - eye[2], mpc = Math.max(1e-9, Math.sqrt(x * x + y * y + z * z));
    const angularKpc = halfLight(s) * (1 + s.z);
    size[i] = angularKpc * focal / (1000 * mpc);
    if (!whole) continue;
    const share = i < out.length ? asPoint(angularKpc, mpc, focal) : 0;
    if (i < out.length) out[i] = whole * share;
    rows[i] = whole * (1 - share);
  }
  return { points: out, rows, size };
}
