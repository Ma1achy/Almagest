import { calciteAtDepth } from '../../../waters/calcite';
import { exp } from '../../../../../core/math/det';
import type { Vector3 } from '../../../../../core/math/vec';
import { clamp, len, noise, sat, scale, shown, smooth } from '../../../terrain/noise';
import { stoneBands } from '../../../terrain/relief/detail/cover';
import { readKnownAt } from '../globe';
import { bareRock, growingUnder } from './growing';
import { wet } from '../record';
import { airOf, shutShare, type Forming, type Living, type LivingSheet } from './relief';

// source: OURS, ground of which only the relief is known is neither called dry nor wet
const NEITHER = 0.5, UNGROWN = { damp: 0, wood: 0, grass: 0, snow: 0 };
export const LIVE = ['basalt', 'sandstone', 'dust', 'stained soil', 'dark sand', 'shale', 'leaves', 'snow'] as const;
export interface LivingMatter { share: Float64Array; loose: number; cover: [number, number, number, number]; wet?: number; water?: number }

export function rockShares(seed: number, d: Vector3, o: Float64Array, bare: number) {
  const kind = sat(0.5 + 0.7 * noise(d[0] * 6, d[1] * 6, d[2] * 6, seed + 808));
  o[0]! += bare * kind * 0.8; o[5]! += bare * (1 - kind); o[1]! += bare * kind * 0.2;
}

const BARE_MYR = 10, SHELF_M = 130;
// source: ESTIMATE, young floor shows its basalt until some 10 million years of ooze lie on it, the shelf holds sand and mud, and the surviving share of carbonate sediment (0 to 1) follows calcite saturation
function seaFloor({ planet, globe: { crust } }: Living | Forming, d: Vector3, deepM: number, o: Float64Array) {
  const age = crust ? readKnownAt(crust.floorAge, crust.n, d) : NaN, bare = age >= 0 ? exp(-age / BARE_MYR) : 0;
  const shelf = smooth(2 * SHELF_M, SHELF_M, deepM);
  const pale = wet(planet) ? sat(calciteAtDepth(deepM, planet.solution?.pH)) : 0;
  o[0] = bare;
  o[1] = (1 - bare) * shelf * 0.7;
  o[2] = (1 - bare) * (1 - shelf) * pale;
  o[5] = (1 - bare) * (shelf * 0.3 + (1 - shelf) * (1 - pale));
}

export function livingMatter(w: Living | Forming, d: Vector3, s: LivingSheet, i: number, rise: Vector3, texel: number, out: LivingMatter): void {
  const p = w.planet, h = (s.reliefM ?? s.h)[i]!, seed = p.seed, n = (f: number, k: number) => noise(d[0] * f, d[1] * f, d[2] * f, seed + k), q = scale(d, w.radiusM);
  const fine = (l: number, k: number) => shown(l, texel) * noise(q[0] / l, q[1] / l, q[2] / l, seed + k);
  const air = airOf(w), tan = len(rise);
  const { moist, damp, wood, grass, snow, rock } = air ? growingUnder(w, air, d, s, i, rise, texel) : { ...UNGROWN, moist: wet(p) ? NEITHER : 0, rock: bareRock(tan, s.lost[i]!) };
  const sea = 1 - shutShare(w.globe, d), beach = h > -400 && h < 5 ? sea * smooth(5, 2.2, h) * smooth(0.16, 0.05, tan) : 0, dry = smooth(0.42, 0.1, moist), o = out.share;
  o.fill(0);
  if (h < 0) {
    seaFloor(w, d, -h, o);
    out.loose = 1; out.cover = stoneBands(0.002); out.water = s.water[i]!; out.wet = 1;
    return;
  }
  let left = 1;
  const take = (k: number, v: number) => { const x = left * sat(v); o[k]! += x; left -= x; };
  take(7, snow); take(1, 0.85 * beach);
  const bare = left * rock * 0.85; rockShares(seed, d, o, bare); left -= bare;
  take(6, 0.93 * wood);
  const g = left * Math.max(grass, wood), green = 0.84 * (1 - 0.72 * dry), straw = 0.55 * (1 - green); const pale = w.grown ? 0.22 * green * (g - Math.min(g, left * wood)) * smooth(900, 90, texel) : 0; o[6]! += green * g - pale; o[1]! += straw * g + pale; o[3]! += (1 - green - straw) * g; left -= g;
  const sand = dry * sat(0.45 + 0.6 * n(11, 809) + 0.35 * fine(14000, 810)); o[1]! += left * (0.2 + 0.38 * sand); o[5]! += left * (0.05 + 0.12 * sand); o[2]! += left * 0.45 * dry * (1 - 0.6 * sand); left -= left * (0.25 + 0.5 * sand) + left * 0.45 * dry * (1 - 0.6 * sand); o[3]! += Math.max(left, 0) * 0.8; o[4]! += Math.max(left, 0) * 0.2;
  const all = o.reduce((a, b) => a + b, 0); for (let k = 0; k < o.length; k++) o[k]! /= all;
  out.loose = sat(1 - rock);
  const k = clamp(0.02 + 0.25 * rock + 0.1 * s.rubble[i]! * (1 - wood), 0.002, 0.4) * (1 - 0.9 * snow);
  out.cover = stoneBands(k);
  out.water = s.water[i]!;
  out.wet = sat(Math.max(0.35 * smooth(0.6, 1.8, moist), damp, h > -300 && h < 1.4 ? sea : 0));
}
