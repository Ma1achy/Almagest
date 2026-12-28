import { type Vector3, add, clamp, cross, dot, fbm, mix, noise, sat, scale, smooth, unit } from '../planet-surfaces/core.ts';
import {
  FIELDS,
  WORLD_FIELDS,
  earthHeightFrom,
  macroWith,
  makeWorlds,
  prepareWith,
  relief,
  warpV,
  type Kind,
  type World,
} from '../planet-surfaces/worlds.ts';
import { exposure } from './craters.ts';

export { FIELDS, WORLD_FIELDS, relief, type Kind, type World };
export const WORLDS: Record<Kind, World> = makeWorlds();

const tect = { land: 0, age: 0, belt: 0, trench: 0, rift: 0 };
function tectonics(w: World, d: Vector3): void {
  const P = w.plates!, q = warpV(d, 3.1, 0.07, w.seed + 40), W = P.map(p => Math.acos(clamp(dot(p.c, q), -1, 1)));
  let i = 0; for (let j = 1; j < P.length; j++) if (W[j]! < W[i]!) i = j;
  let ws = 1, land = P[i]!.land, age = 120, belt = 0, trench = 0, rift = 0;
  const vi = cross(P[i]!.w, d);
  for (let j = 0; j < P.length; j++) {
    if (j === i) continue;
    const b = (W[j]! - W[i]!) / 2 * w.R; if (b > 4e6) continue;
    const e = Math.exp(-b / 2.5e5); ws += e; land += e * P[j]!.land;
    const n = unit(add(P[j]!.c, scale(P[i]!.c, -1))), vj = cross(P[j]!.w, d);
    const closeCmYr = (dot(vi, n) - dot(vj, n)) * 6;
    if (closeCmYr < 0) {
      age = Math.min(age, b / (Math.max(-closeCmYr, 0.7) / 2 * 1e4));
      rift = Math.max(rift, Math.exp(-((b / 6e4) ** 2)) * sat(-closeCmYr / 3));
    } else {
      belt += sat(closeCmYr / 6) * Math.exp(-(((b - 2.2e5) / 2.6e5) ** 2));
      trench = Math.max(trench, sat(closeCmYr / 3) * Math.exp(-((b / 5e4) ** 2)));
    }
  }
  tect.land = land / ws; tect.age = age; tect.belt = Math.min(belt, 1.2); tect.trench = trench; tect.rift = rift;
}

const continent = (w: World, d: Vector3) => {
  tectonics(w, d);
  return 0.9 * (tect.land - 0.45) + 0.55 * fbm(d, 1.1, 1, 0.72, 0.002, w.seed + 60);
};

function earthHeight(w: World, d: Vector3): { h: number; belt: number; land: number } {
  return earthHeightFrom(w, d, continent(w, d), tect, false);
}

export function prepare(w: World): World {
  return prepareWith(w, continent, (world, d) => earthHeight(world, d).h);
}

export function macro(w: World, d: Vector3, o: Float64Array, i = 0): void {
  macroWith(w, d, o, i, earthHeight, (world, dir, out, idx) => {
    const s = world.seed, q = warpV(dir, 2.6, 0.1, s), side = dot(q, world.axis);
    const m = fbm(q, 0.9, 1, 0.8, 0.03, s + 3) + 1.5 * side;
    const flood = smooth(1.35, 1.5, m);
    let h = 1500 * fbm(dir, 1.2, 1, 0.9, 0.05, s + 6) * (1 - 0.6 * flood) - 1500 * smooth(0.7, 1.5, m);
    h = mix(h, -2300 + 200 * noise(dir[0] * 3, dir[1] * 3, dir[2] * 3, s + 8), flood);
    const n1 = mix(exposure(world.age), exposure(3.3 + 0.12 * noise(dir[0] * 4, dir[1] * 4, dir[2] * 4, s + 9)), flood);
    out[idx] = h; out[idx + 1] = 1 - flood; out[idx + 2] = 250; out[idx + 3] = 0;
    out[idx + 4] = n1; out[idx + 5] = 0; out[idx + 6] = flood; out[idx + 7] = 0;
  });
}
