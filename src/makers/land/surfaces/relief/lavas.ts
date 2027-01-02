import { cos, sin } from '../../../../core/math/det';
import { Rand, cell, cells, hash4, len, noise, scale, smooth, sub, unit, type Vector3 } from '../core.ts';
import { FIELDS, WORLD_FIELDS, macro, type World } from '../worlds.ts';
import { basins, exposure, gatherSteps, type Crater } from './craters.ts';
import { LEAST_BASIN_M, LEAST_WAY, findLava, lava, levelOver } from './mare.ts';

interface Eruption { c: Vector3; levelM: number; reachM: number; endM: number; n1: number; rich: number }
const wide = new WeakMap<World, readonly Crater[]>(), known = new WeakMap<World, readonly Eruption[]>();

export function* lavaBasinSteps(w: World): Generator<void, readonly Crater[]> {
  const held = wide.get(w);
  if (held || !w.craters) return held ?? [];
  const n1 = exposure(w.age), all = basins(w.R, n1, w.craters, w.seed + 900), m = new Float64Array(FIELDS);
  yield* gatherSteps([0, 0, 0], w.R, w.R, n1, w.craters, w.seed + 901, 2 * LEAST_BASIN_M, all);
  for (const k of all) { macro(w, unit(k.c), m); k.thin = m[WORLD_FIELDS.flood]!; }
  wide.set(w, all.sort((a, b) => b.R - a.R));
  return all;
}

// source: Hiesinger et al. 2011, the 291 dated units of lava as LROC gives them out (HIESINGER2011_MARE_AGE_UNITS), measured here by their area: so many parts in a hundred are younger than so many Gyr
const YOUNGER = [[0, 1.2], [0.02, 1.3], [0.1, 2.1], [0.25, 3], [0.5, 3.4], [0.75, 3.5], [0.9, 3.6], [1, 3.8]] as const;
function ageGyr(u: number): number {
  const i = Math.max(1, YOUNGER.findIndex(([part]) => part >= u)), [a, from] = YOUNGER[i - 1]!, [b, to] = YOUNGER[i]!;
  return from + (to - from) * (u - a) / (b - a);
}

// source: the same units, half of the area is in units of 30,000 km2 and more: one vent for each. ESTIMATE of how far lava ran from it, and of how steep it lay: a few tenths of a metre in a kilometre, and where it froze at its end a few hundredths
const APART_M = 1.6e5, LIES = 5e-4, ENDS = 0.03, END_M = 1e5;
export const NO_LAVA_M = -2e4;
// source: ESTIMATE, lava that stood so low would show in hardly any crater
const LOWEST_M = -6000;

// source: ESTIMATE, so that seas cover a third of the near side of the Moon
const LOSES_M = 550;

export function* eruptionSteps(w: World): Generator<void, readonly Eruption[]> {
  const held = known.get(w);
  if (held || !w.craters) return held ?? [];
  const large = yield* lavaBasinSteps(w), all: Eruption[] = [], m = new Float64Array(FIELDS), s = w.seed, many = Math.round(4 * Math.PI * (w.R / APART_M) ** 2);
  for (let i = 0; i < many; i++) {
    if (i % 32 === 0) yield;
    const r = new Rand(hash4(i, 7, 3, s + 42)), z = 1 - 2 * (i + r.u()) / many, a = 2 * Math.PI * (i * 0.6180339887498949 + 0.5 * r.u() / Math.sqrt(many)), flat = Math.sqrt(1 - z * z);
    const d: Vector3 = [flat * cos(a), flat * sin(a), z], c = scale(d, w.R);
    macro(w, d, m);
    findLava(large, c, m[WORLD_FIELDS.flood]!, exposure(ageGyr(r.u())), s);
    if (lava.way <= LEAST_WAY) continue;
    const n1 = lava.n1, levelM = levelOver(m) - LOSES_M + 60 * (r.u() - r.u());
    // source: Sato et al. 2017, the seas hold 3.9 percent of titanium oxide on average, up to 12.6, patchy from flow to flow: 23 percent of the soil of Apollo 11 (7.56) among that of Apollo 12 (2.81) gives as much. ESTIMATE, a source under the crust is some 800 km wide, and what one region threw up is alike
    const region = smooth(-0.5, 1.5, noise(c[0] / 8e5, c[1] / 8e5, c[2] / 8e5, s + 40)), own = r.u();
    if (levelM < LOWEST_M) continue;
    cells(c[0] / 4.6e5, c[1] / 4.6e5, c[2] / 4.6e5, s + 43);
    const reachM = APART_M * (0.5 + 0.7 * r.u());
    all.push({ c, levelM, reachM, endM: 1.35 * (reachM + END_M), n1, rich: Math.min(1, region * (0.24 + 0.56 * (cell.id >>> 20) / 4095 + 0.35 * own) + 0.06 * own) });
  }
  known.set(w, all);
  return all;
}

export const eruptionsNear = (all: readonly Eruption[], c: Vector3, rad: number) => all.filter(e => len(sub(e.c, c)) < rad + e.endM);

export const lies = { levelM: NO_LAVA_M, n1: 0, rich: 0 };
// source: OURS, the lava that stands highest lies on top, so where two meet their faces pass into one another and there is no wall; impacts have mixed their soils where they stand within some metres
const MIXED_M = 8;
export function lavaAt(all: readonly Eruption[], p: Vector3, seed: number): typeof lies {
  let top: Eruption | undefined, next: Eruption | undefined, levelM = NO_LAVA_M, under = NO_LAVA_M, lobes = 0;
  for (const e of all) {
    const x = p[0] - e.c[0], y = p[1] - e.c[1], z = p[2] - e.c[2], squared = x * x + y * y + z * z;
    if (squared > e.endM * e.endM) continue;
    const away = Math.sqrt(squared);
    lobes ||= 1 + 0.16 * noise(p[0] / 7e4, p[1] / 7e4, p[2] / 7e4, seed + 41) + 0.07 * noise(p[0] / 1.9e4, p[1] / 1.9e4, p[2] / 1.9e4, seed + 44);
    const far = away * lobes, at = e.levelM - LIES * far - ENDS * Math.max(0, far - e.reachM);
    if (at > levelM) { next = top; under = levelM; top = e; levelM = at; } else if (at > under) { next = e; under = at; }
  }
  const other = next ? 0.5 * smooth(MIXED_M, 0, levelM - under) : 0;
  lies.levelM = levelM; lies.n1 = top?.n1 ?? 0;
  lies.rich = top ? top.rich * (1 - other) + (next?.rich ?? 0) * other : 0;
  return lies;
}
