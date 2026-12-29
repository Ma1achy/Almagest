/**
 * Where on a globe an old piece of land may be put (src/ground/kept.json, written by tests/unit/ground-kept.test.ts): dry, level ground a little over the sea, so that the air there is the air its
 * record means and no sea, river or mountainside stands over it. On a globe without a sea: near the zero of its heights.
 */
import { CELLS, faceOf, texelM } from '../../src/photometric/body/land/cube';
import { groundHeight, sheet, world, type Land } from '../../src/photometric/body/land/relief';
import type { LivingSheet } from '../../src/photometric/body/living/relief';
import type { V3 } from '../../src/photometric/body/light';

export type At = [face: number, u: number, v: number];
const LOOKED = 2000, RINGS_M = [600, 1300, 3000, 9000, 25000] as const, unit = (v: V3): V3 => { const l = Math.hypot(...v); return v.map(x => x / l) as V3; };
/** `sea`: whether the globe has one. Of the places looked at, spread evenly, the one with the gentlest ground round it, out to 25 km. `rise`: the steepest way there, as a share of the way. */
export function spotOn(land: Land, radiusM: number, sea: boolean): { at: At; rise: number } {
  const { place: _, ...bare } = land, w = world(bare as Land, radiusM), high = (wide: number) => groundHeight(w, Math.max(0, Math.round(Math.log2(texelM(radiusM, 0) / wide)))), far = high(2000), near = high(150);
  const all: { d: V3; rise: number }[] = [];
  for (let k = 0; k < LOOKED; k++) {
    const z = 1 - 2 * (k + 0.5) / LOOKED, r = Math.sqrt(1 - z * z), a = k * 2.399963229728653, d: V3 = [r * Math.cos(a), r * Math.sin(a), z];
    // Away from the poles, whose cold is no place's.
    if (Math.abs(z) > 0.75) continue;
    const h = far(d); if (sea ? h < 100 || h > 500 : Math.abs(h) > 500) continue;
    all.push({ d, rise: steepest(far, d, h, [9000, 25000]) });
  }
  all.sort((a, b) => a.rise - b.rise);
  let best: { at: At; rise: number } | undefined;
  for (const { d } of all.slice(0, 40)) {
    const h = near(d), f = faceOf(d); if (sea ? h < 60 : Math.abs(h) > 600) continue;
    const rise = steepest(near, d, h, RINGS_M); if (best && rise >= best.rise || rise === Infinity || sea && wet(f.face, f.u, f.v)) continue;
    best = { at: [f.face, Math.round(f.u * 1e6) / 1e6, Math.round(f.v * 1e6) / 1e6], rise };
  }
  if (!best) throw new Error('No level ground was found');
  return best;
  /** Steepest way up or down to any of eight points on each ring; no way at all where one lies near the sea. */
  function steepest(h: (d: V3) => number, d: V3, here: number, rings: readonly number[]): number {
    const x = unit([-d[1], d[0], 0]), y: V3 = [d[1] * x[2] - d[2] * x[1], d[2] * x[0] - d[0] * x[2], d[0] * x[1] - d[1] * x[0]]; let most = 0;
    for (const m of rings) for (let k = 0; k < 8; k++) { const c = Math.cos(k * Math.PI / 4) * m / radiusM, s = Math.sin(k * Math.PI / 4) * m / radiusM, there = h(unit([0, 1, 2].map(i => d[i]! + x[i]! * c + y[i]! * s) as V3)); most = Math.max(most, Math.abs(there - here) / m); if (sea && there < 10) return Infinity; }
    return most;
  }
  /** Whether a river or lake lies within some 4 km. */
  function wet(face: number, u: number, v: number): boolean {
    const level = Math.round(Math.log2(texelM(radiusM, 0) / 250)), n = 32, of = (t: number) => Math.round((t + 1) * CELLS / 2 * 2 ** level) - n / 2;
    return (sheet(w, face, level, of(u), of(v), n, n) as Partial<LivingSheet>).water?.some(x => x > 0) ?? false;
  }
}
