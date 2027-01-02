import { crustFields } from '../../terrain/hills';
import { atOnce } from '../../../../core/workers/steps';
import { atan2, cos, exp, pow, sin } from '../../../../core/math/det';
import { Rand, basis, cross, dot, len, noise, scale, shown, smooth, sub, unit, type Vector3 } from '../core.ts';
import { FIELDS, WORLD_FIELDS, macro, type World } from '../worlds.ts';
import { basins, exposure, gatherSteps } from './craters.ts';
import { findLava, lava } from './mare.ts';

// source: Hurwitz et al. 2013, 194 sinuous rilles on the Moon, on average 33 km long, 480 m wide and 49 m deep; Wilhelms 1987, some come from the border of sea and highland. ESTIMATE of the spread
interface Rille { at: Vector3; on: Vector3; aside: Vector3; longM: number; wideM: number; deepM: number; seed: number }
// source: Head and Gifford 1980, some 200 mare domes, gentle, round, many with a pit on top; ESTIMATE of 3 to 17 km across and flanks of 2 to 3 degrees, in groups near vents
interface Dome { at: Vector3; R: number; highM: number; pit: number }
export interface Vents { rilles: readonly Rille[]; domes: readonly Dome[] }
const NONE: Vents = { rilles: [], domes: [] };
const known = new WeakMap<World, Vents>();
// source: ESTIMATE, so many tries find some 200 rilles on a moon whose seas cover a sixth of it
const TRIES = 9000, SHORE_M = 6e4;
// source: the laws of a dome below, no dome is wider and every rille is narrower
const DOME_M = 1500, DOMES_M = 7000, WIDEST_M = DOME_M + DOMES_M;

const DOME_SHARE = 0.2;

function* trials(r: Rand, w: World) {
  const fields: Float64Array[] = [];
  let i = 0;
  while (i < TRIES) {
    const batch = [], directions: Vector3[] = [];
    do {
      const at = r.dir(), turn = 2 * Math.PI * r.u(), pick = r.u(), size = r.u() + r.u() - 1, long = r.u(), seed = Math.floor(r.u() * 2 ** 31);
      directions.push(at);
      const m: Float64Array = fields[batch.length] ??= new Float64Array(FIELDS);
      batch.push({ at, turn, pick, size, long, seed, m });
      i++;
      if (pick <= DOME_SHARE) break;
    } while (i < TRIES && i % 32);
    if (typeof document === 'undefined') crustFields(directions, w, fields);
    else for (const { at, m } of batch) macro(w, at, m);
    yield* batch;
  }
}

export function ventsOf(w: World, texel = 0): Vents {
  return atOnce(ventSteps(w, texel));
}

export function* ventSteps(w: World, texel = 0): Generator<void, Vents> {
  // source: a jump to the Moon in Node (2 January 2027), 145 of the 270 ms of its first wide page went into finding vents that no texel of it shows
  if (shown(WIDEST_M, texel) <= 0) return NONE;
  const held = known.get(w);
  if (held || !w.craters) return held ?? NONE;
  const n1 = exposure(w.age), large = basins(w.R, n1, w.craters, w.seed + 900);
  yield* gatherSteps([0, 0, 0], w.R, w.R, n1, w.craters, w.seed + 901, 1.2e5, large);
  large.sort((a, b) => b.R - a.R);
  const r = new Rand(w.seed + 907), rilles: Rille[] = [], domes: Dome[] = [];
  const shore = new Float64Array(FIELDS);
  function open(d: Vector3, fields?: Float64Array) {
    if (!fields) macro(w, d, shore);
    const m = fields ?? shore;
    findLava(large, scale(d, w.R), m[WORLD_FIELDS.flood]!, m[WORLD_FIELDS.aux]!, w.seed);
    return lava.open;
  }
  let visited = 0;
  for (const { at, turn, pick, size, long, seed, m } of trials(r, w)) {
    if (++visited % 32 === 0) yield;
    if (open(at, m) < 0.9) continue;
    const [e, n] = basis(at), to = (a: number): Vector3 => unit([0, 1, 2].map(k => at[k]! + (cos(a) * e[k]! + sin(a) * n[k]!) * SHORE_M / w.R) as Vector3);
    if (open(to(turn + Math.PI)) > 0.1 || open(to(turn)) < 0.9) continue;
    const on: Vector3 = [0, 1, 2].map(k => cos(turn) * e[k]! + sin(turn) * n[k]!) as Vector3;
    const wideM = 480 * exp(1.3 * size), longM = 33e3 * exp(2.2 * (long - 0.5)) * pow(wideM / 480, 0.5);
    rilles.push({ at, on, aside: cross(at, on), longM, wideM, deepM: 0.1 * wideM, seed });
    if (pick > DOME_SHARE) continue;
    for (let k = 3 + Math.floor(6 * r.u()); k > 0; k--) {
      const a = 2 * Math.PI * r.u(), far = 3.5e4 * r.u(), R = DOME_M + DOMES_M * r.u() * r.u(), d = unit([0, 1, 2].map(j => at[j]! + (cos(a) * e[j]! + sin(a) * n[j]!) * far / w.R) as Vector3);
      domes.push({ at: d, R, highM: R * (0.025 + 0.02 * r.u()), pit: 0.06 + 0.08 * r.u() });
    }
  }
  const all = { rilles, domes };
  known.set(w, all);
  return all;
}

export function ventsNear(w: World, c: Vector3, rad: number, texel = 0, all = ventsOf(w, texel)): Vents {
  const far = (at: Vector3) => len(sub(scale(at, w.R), c)) - rad;
  return { rilles: all.rilles.filter(k => far(k.at) < 1.3 * k.longM), domes: all.domes.filter(k => far(k.at) < 1.1 * k.R) };
}

// source: geometry, e to a noise of spread s is e^(s^2 / 2) on average, here with the spreads of `open` below; without this the channels were a twelfth wider than the widths measured on the Moon that they are drawn from
const EVEN = exp(-(0.35 * 0.35 + 0.19 * 0.19 + 0.07 * 0.07 + 0.027 * 0.027) / 2);
export function ventRelief(v: Vents, R: number, p: Vector3, texel: number): number {
  let h = 0;
  for (const k of v.domes) {
    const r = len(sub(p, scale(k.at, R))) / k.R;
    if (r < 1) h += shown(k.R, texel) * k.highM * ((1 - r * r) * (1 - r * r) - 0.3 * smooth(k.pit, 0.4 * k.pit, r));
  }
  let cut = 0;
  for (const k of v.rilles) {
    const seen = shown(k.wideM, texel);
    if (seen <= 0) continue;
    const x = R * atan2(dot(p, k.on), dot(p, k.at)), y = dot(p, k.aside), W = k.wideM;
    if (x < -3 * W || x > k.longM || Math.abs(y) > 0.35 * k.longM + 6 * W) continue;
    // source: ESTIMATE from LROC WAC at Hadley, long bends and kinks a few widths apart
    const bend = (at: number) => W * (9 * noise(at / (38 * W), 0.5, 0.5, k.seed) + 2.6 * noise(at / (9 * W), 1.5, 0.5, k.seed) + 1.1 * noise(at / (4.2 * W), 2.5, 0.5, k.seed));
    const along = Math.max(x, 0), off = y - bend(along) + bend(0), lean = (bend(along + W / 2) - bend(along - W / 2)) / W;
    // source: OURS, geometry: an unevenness of more than a sixth of its own length over the width would break the edge into islands
    const far = off / Math.sqrt(1 + lean * lean), slump = (l: number, q: number) => noise(p[0] / l, p[1] / l, p[2] / l, k.seed + q);
    const open = EVEN * exp(0.35 * noise(x / (5 * W), 0.5, 4.5, k.seed) + 0.19 * slump(1.2 * W, 1) + 0.07 * shown(0.45 * W, texel) * slump(0.45 * W, 2) + 0.027 * shown(0.17 * W, texel) * slump(0.17 * W, 3));
    const t = Math.abs(far) / (0.5 * W * open);
    const end = 1 - smooth(0.55, 1, x / k.longM), bed = x < 0 ? 0 : smooth(1.1, 0.35, t) * (1 + 0.15 * noise(x / (3 * W), far / W, 6.5, k.seed)) * end;
    const mouth = smooth(1, 0.35, Math.hypot(x / 1.6, y) / (1.25 * W));
    cut = Math.max(cut, seen * k.deepM * Math.max(bed, 1.6 * mouth));
  }
  return h - cut;
}
