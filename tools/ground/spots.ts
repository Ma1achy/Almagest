/**
 * Where on a globe an old piece of land may be put (src/makers/ground/kept.json, written by tests/unit/makers/ground/kept.test.ts): dry, level ground a little over the sea, so that the air there is the air its
 * record means and no sea, river or mountainside stands over it. On a globe without a sea: near the zero of its heights.
 */
import { CELLS, faceOf, texelM } from '../../src/core/math/cube';
import { groundHeight, sheet, world, type Land } from '../../src/kinds/planet/land/ground/relief';
import type { LivingSheet } from '../../src/kinds/planet/living/ground/relief';
import type { V3 } from '../../src/core/light/sunlight';

export type At = [face: number, u: number, v: number];
/** Ground that rises by more than this share of the way is no level spot (OURS). */
const STEEPEST = 0.1;
const LOOKED = 2000, RINGS_M = [600, 1300, 3000, 9000, 25000] as const, unit = (v: V3): V3 => { const l = Math.hypot(...v); return v.map(x => x / l) as V3; };
/** Points spread evenly over a globe. */
export const allOver = (): V3[] => Array.from({ length: LOOKED }, (_, k) => { const z = 1 - 2 * (k + 0.5) / LOOKED, r = Math.sqrt(1 - z * z), a = k * 2.399963229728653; return [r * Math.cos(a), r * Math.sin(a), z]; });
/** Points where a sun over `to` stands `rad` over the level ground, all the way round. */
export function underSun(to: V3, rad: number): V3[] {
  const x = unit(Math.abs(to[2]) < 0.9 ? [-to[1], to[0], 0] : [0, to[2], -to[1]]), y: V3 = [to[1] * x[2] - to[2] * x[1], to[2] * x[0] - to[0] * x[2], to[0] * x[1] - to[1] * x[0]], c = Math.cos(rad), s = Math.sin(rad);
  return Array.from({ length: LOOKED }, (_, k) => { const a = 2 * Math.PI * k / LOOKED; return unit([0, 1, 2].map(i => to[i]! * s + (x[i]! * Math.cos(a) + y[i]! * Math.sin(a)) * c) as V3); });
}
/** `sea`: whether the globe has one. Of the places looked at (`among`; else spread evenly), the one with the gentlest ground round it, out to 25 km. `rise`: the steepest way there, as a share of the way. */
export function spotOn(land: Land, radiusM: number, sea: boolean, among: readonly V3[] = allOver()): { at: At; rise: number } {
  const { place: _, ...bare } = land, w = world(bare as Land, radiusM), high = (wide: number) => groundHeight(w, Math.max(0, Math.round(Math.log2(texelM(radiusM, 0) / wide)))), far = high(2000), near = high(150);
  const all: { d: V3; rise: number }[] = [];
  for (const d of among) {
    // Away from the poles, whose cold is no place's.
    if (Math.abs(d[2]) > 0.75) continue;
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
  if (!best) throw new Error(`No ${sea ? 'dry, ' : ''}level ground was found at ${among.length} points`);
  if (sea && best.rise > STEEPEST) throw new Error(`The most level dry ground of ${among.length} points rises by ${(100 * best.rise).toFixed(0)} %`);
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
