import { atOnce } from '../../../../core/workers/steps';
import { ridges as ridgeNoise } from '../../terrain/noise';
import { type Vector3, Rand, cell, cells, cross, dot, fbm, len, lost, mad, mix, noise, sat, scale, shown, smooth, sub, unit } from '../core.ts';
import { Rivers, toSegment, type Node } from '../network.ts';
import { LEAST_BASIN_M } from './mare';
import { impactReachM, leastBowlRadiusM } from '../../terrain/craters-stamp.ts';
import { log2, two } from '../../../../core/math/det';
import { REACH, TOP, exposure, secondarySteps, type Crater, type CraterLaw, type ImpactSurvey } from '../../terrain/craters-law.ts';
import { WORLD_FIELDS, FIELDS, type World } from '../worlds.ts';

export interface Round { c: Vector3; rad: number; horizon?: boolean }
interface Found extends Round { w: World; texel: number; craters: readonly Crater[] }
type Basins = (R: number, n1: number, l: CraterLaw, seed: number) => Crater[];
type Gather = (c: Vector3, rad: number, R: number, n1: number, l: CraterLaw, seed: number, dmin: number, out: Crater[], survey: ImpactSurvey) => void | Generator<void, void>;
const lately: Found[] = [];

export function collectPatchCraters(...args: Parameters<typeof patchCraterSteps>): void {
  atOnce(patchCraterSteps(...args));
}

export function* patchCraterSteps(w: World, c: Vector3, rad: number, texel: number, big: WeakMap<World, Crater[]>, basinsFn: Basins, gatherFn: Gather, out: Crater[], page?: Round): Generator<void, void> {
  if (!w.craters) return;
  const holds = (q: Round) => len(sub(c, q.c)) + rad <= q.rad;
  let found = lately.find(q => q.w === w && q.texel === texel && (!q.horizon || page?.horizon) && holds(q));
  if (!found && page && page.rad < w.R / 4 && holds(page)) {
    found = { ...page, w, texel, craters: yield* allCraters(w, page.c, page.rad, texel, big, basinsFn, gatherFn, page?.horizon) };
    lately.unshift(found);
    if (lately.length > 4) lately.pop();
  }
  const near = spotsOf(w, texel) ? rad + texel : rad;
  const candidates = found?.craters ?? (yield* allCraters(w, c, rad, texel, big, basinsFn, gatherFn, page?.horizon));
  for (const k of candidates) {
    if (found) {
      const reachM = k.within !== undefined ? rad + k.within : 2 * k.R >= TOP ? rad + 3.1 * k.R : near + REACH * two(Math.floor(log2(2 * k.R)));
      if (Math.abs(k.c[0] - c[0]) > reachM || Math.abs(k.c[1] - c[1]) > reachM || Math.abs(k.c[2] - c[2]) > reachM || len(sub(k.c, c)) > reachM) continue;
    }
    out.push(k);
  }
}

const spotsOf = (w: World, texel: number) => w.kind === 'moon' && texel > 15;
function* allCraters(w: World, c: Vector3, rad: number, texel: number, big: WeakMap<World, Crater[]>, basinsFn: Basins, gatherFn: Gather, horizon = false): Generator<void, Crater[]> {
  const l = w.craters!, out: Crater[] = [];
  let b = big.get(w);
  if (!b) {
    b = basinsFn(w.R, exposure(w.age), l, w.seed + 900);
    big.set(w, b);
  }
  for (const k of b) if (len(sub(k.c, c)) < rad + 3.1 * k.R) out.push(k);
  // source: craters-stamp.ts brighten, a young crater is seen by its bright soil where its bowl is not; craters under 30 m throw none
  const spots = spotsOf(w, texel), halos = spots || w.kind === 'rock' && texel > 15;
  // source: drawDiameter samples [D, 2D], so the largest radius in the bin is D. A horizon needs no bright soil but a basin can still let lava up.
  const leastM = spots ? horizon ? Math.min(leastBowlRadiusM(texel), LEAST_BASIN_M) : 0.5 * texel : (halos ? 0.7 : 2) * texel;
  const survey: ImpactSurvey = { keep: (radiusM, fresh, left) => radiusM >= texel || fresh > 0.05 || spots && left > 0.3 };
  const gather = gatherFn(c, spots ? rad + texel : rad, w.R, exposure(w.age), l, w.seed + 901, leastM, out, survey);
  if (gather) yield* gather;
  yield* secondarySteps(c, rad, w.R, exposure(w.age), l, w.seed + 901, 2 * texel, b, out, true);
  return out.sort((x, y) => y.R - x.R);
}

export interface Arc { c: Vector3; pole: Vector3; e: Vector3; half: number; w: number; H: number; age: number; tint: number }
export interface Bump { p: Vector3; r: number; h: number; id: number; thrown?: true }

export const LEVELS = 6;
// source: ESTIMATE, valley depth m per level at 1 g
export const RELIEF = [1500, 1300, 850, 520, 300, 170];

export function ridges(p: Vector3, l0: number, a0: number, H: number, texel: number, seed: number, lmin: number): number {
  return ridgeNoise(p, l0, a0, H, texel, seed, lmin, 'reciprocal');
}

export function makeRiverCache(macroFn: (w: World, d: Vector3, o: Float64Array) => void): (w: World) => Rivers {
  const map = new WeakMap<World, Rivers>();
  return (w: World) => {
    let r = map.get(w);
    if (!r) {
      const o = new Float64Array(FIELDS);
      r = new Rivers(w.R, w.seed + 5, w.kind === 'earth' ? 243e3 : 162e3, d => { macroFn(w, d, o); return o[0]!; });
      map.set(w, r);
    }
    return r;
  };
}

export function putArc(
  p: Vector3,
  r: Rand,
  L: number,
  W: number,
  H: number,
  centre: Vector3,
  rad: number,
  out: Arc[],
): void {
  const n = unit(p), t = unit(cross(n, r.dir()));
  const bend = unit(mad(cross(n, t), n, 0.5 * r.n()));
  const a: Arc = {
    c: p,
    pole: bend,
    e: t,
    half: L * (0.6 + 0.8 * r.u()) / 2,
    w: W * (0.5 + r.u()),
    H: H * (0.5 + r.u()),
    age: r.u(),
    tint: r.u(),
  };
  if (len(sub(p, centre)) < rad + a.half + 4 * a.w) out.push(a);
}

export interface PatchItems {
  bounds?: { texelM: number; reachM: Float64Array };
  craters: Crater[];
  links: Node[][];
  arcs: Arc[];
  bumps: Bump[];
}

export function focusPatch(
  w: World,
  all: PatchItems,
  d: Vector3,
  rad: number,
  bumpReach: (k: Bump) => number,
  riverOf: (w: World) => Rivers,
  texel: number,
): PatchItems {
  const p = scale(d, w.R);
  const far = (q: Vector3) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
  const within = (q: Vector3, reachM: number) =>
    Math.abs(q[0] - p[0]) < reachM && Math.abs(q[1] - p[1]) < reachM && Math.abs(q[2] - p[2]) < reachM && far(q) < reachM;
  if (all.bounds?.texelM !== texel) {
    const reachM = new Float64Array(all.craters.length);
    for (let i = 0; i < reachM.length; i++) reachM[i] = impactReachM(all.craters[i]!.R, texel);
    all.bounds = { texelM: texel, reachM };
  }
  const { reachM } = all.bounds, craters: Crater[] = [];
  for (let i = 0; i < reachM.length; i++) {
    const k = all.craters[i]!;
    if (within(k.c, rad + reachM[i]!)) craters.push(k);
  }
  const arcs = all.arcs.filter(k => {
    const l = far(k.c);
    if (l > rad + k.half + 5 * k.w) return false;
    const q0 = dot(k.c, k.pole) / w.R;
    return Math.abs(dot(d, k.pole) - q0) * w.R / Math.sqrt(Math.max(1 - q0 * q0, 0.05))
      < rad * 3 + 5 * k.w + 0.12 * Math.min(k.half, 3e5);
  });
  const bumps = all.bumps.filter(k => within(k.p, rad + bumpReach(k)));
  const links = all.links.length
    ? (() => {
      const r = riverOf(w);
      return all.links.map((L, n) => {
        const reach = rad + 0.45 * r.spacing(n) + 14000 * Math.min(1, r.spacing(n) / 3e4) + 0.25 * r.spacing(n);
        return L.filter(k => toSegment(p, k) < reach);
      });
    })()
    : all.links;
  return { craters, links, arcs, bumps };
}

export function warpLinks(p: Vector3, texel: number, seed: number): Vector3 {
  const V: Vector3 = [0, 0, 0];
  let k = 0;
  for (let l = 9e4; l > 700; l /= 3.1, k++) {
    const u = shown(l, texel) * l * 0.055, f = 1 / l;
    if (u > 0) {
      V[0] += u * noise(p[0] * f, p[1] * f, p[2] * f, seed + 200 + k);
      V[1] += u * noise(p[0] * f + 9, p[1] * f, p[2] * f, seed + 220 + k);
      V[2] += u * noise(p[0] * f, p[1] * f + 9, p[2] * f, seed + 240 + k);
    }
  }
  return V;
}

export function evalValley(
  p: Vector3,
  V: Vector3,
  links: Node[][],
  r: Rivers,
  G: number,
  amp: number,
  top: number,
  wet: boolean,
  texel: number,
  c: Float64Array,
): number {
  const q: Vector3 = [p[0] + V[0], p[1] + V[1], p[2] + V[2]];
  let v = 0, water = 0;
  for (let n = 0; n < top; n++) {
    const L = links[n]!, S = r.spacing(n), half = 0.42 * S, wide = 2.6 * (S / 1000) ** 1.25;
    const A = RELIEF[n]! * G * amp;
    let t = 0.62;
    if (S > 2.5 * texel) {
      let dd = 1e30;
      for (const k of L) {
        const e = toSegment(q, k);
        if (e < dd) dd = e;
      }
      const x = Math.max(0, dd - wide * 3) / half;
      t = x >= 1 ? 1 : x ** 0.85 * (1.35 - 0.35 * x);
      if (wet && dd < wide * 1.5 + texel) {
        water = Math.max(water, sat((wide - dd) / Math.max(texel, 0.2 * wide) + 0.5) * Math.min(1, wide / texel * 1.5));
      }
    } else lost.v += (A / half) ** 2 * 0.5;
    v += A * (t - 0.62);
  }
  c[3] = water;
  return v;
}

export function evalLava(
  p: Vector3,
  m: Float64Array,
  rel: number,
  texel: number,
  s: number,
  hIn: number,
  c: Float64Array,
  onCrust?: (melt: number) => { dh: number; stone: number },
): { h: number; stone: number } {
  let h = hIn;
  const T0 = m[WORLD_FIELDS.T]!;
  let melt = m[WORLD_FIELDS.flood]!;
  const LS = 45e3;
  cells(p[0] / LS, p[1] / LS, p[2] / LS, s + 90);
  const lid = cell.id;
  const lr = LS * (0.035 + 0.075 * ((lid >>> 8) & 255) / 255);
  const ld = cell.f1 * LS * (1 + 0.13 * noise(p[0] / 5000, p[1] / 5000, p[2] / 5000, s + 91)) / lr;
  const chance = Math.min(1, 0.15 + 0.9 * rel);
  const sv0 = shown(lr * 1.5, texel);
  const has = (lid & 255) / 255 < chance ? sv0 : 0;
  const pool = has * smooth(1.03, 0.97, ld);
  const fv = shown(6e4, texel);
  const flow = fv * noise(p[0] / 6e4, p[1] / 6e4, p[2] / 6e4, s + 80);
  const lobe = noise(p[0] / 2100 + flow, p[1] / 2100, p[2] / 2100, s + 81);
  h += (1 - melt) * (
    ridges(p, 26000, 420 * rel, 0.85, texel, s + 100, 50)
    + fbm(p, 30, 0.22, 0.8, texel, s + 130, 0.01)
    + 6 * smooth(0, 0.35, lobe) * shown(700, texel)
  );
  let rubble = 0;
  if (onCrust && melt < 0.99) {
    const res = onCrust(melt);
    h += res.dh;
    rubble = res.stone;
  }
  if (has > 0) {
    h += has * (1 - melt) * (ld < 1.03 ? 0 : 160 * ld ** -2.2 * smooth(6, 2, ld));
    h = mix(h, m[WORLD_FIELDS.h]! - 240, pool);
    melt = Math.max(melt, pool);
  }
  let gap = 0, old = 0, wsum = 0, mean = 0;
  for (const [S, wd, sh] of [[2600, 0.03, 1], [240, 0.035, 0.75], [17, 0.045, 0.5]] as [number, number, number][]) {
    const v = shown(S * 0.35, texel), whole = 1.7 * wd * sh;
    mean = 1 - (1 - mean) * (1 - whole);
    if (v > 0) {
      const j = 0.17 * noise(p[0] / S * 1.4, p[1] / S * 1.4, p[2] / S * 1.4, s + 84)
        + 0.03 * noise(p[0] / S * 6, p[1] / S * 6, p[2] / S * 6, s + 83);
      cells(p[0] / S + j, p[1] / S - j, p[2] / S, s + 85 + (S | 0));
      const open2 = ((cell.id >>> 4) & 255) / 255 < sh ? 1 : 0.15;
      const x = cell.edge / (wd * open2 + 1e-6), soft = Math.max(0.35, texel / (S * wd));
      const e = smooth(1 + soft, 1 - Math.min(soft, 0.9), x);
      gap = Math.max(gap, mix(whole, e, v));
      old += v * (cell.id & 255) / 255;
      wsum += v;
      h += melt * v * Math.min(1.2, S * 0.002) * (smooth(0, 3, x) - 0.6);
    } else gap = Math.max(gap, whole);
  }
  const active = Math.max(
    melt,
    smooth(0.55, 0.9, m[WORLD_FIELDS.aux]!),
    0.5 * mix(0.03, smooth(1.6, 2.0, flow) * smooth(0.1, 0.5, lobe), fv * shown(4e3, texel)),
  );
  const hidden = (1 - melt) * (1 - sv0) * chance * 4.18879 * 4.83e-4;
  c[1] = T0;
  c[2] = gap * active + hidden * mean;
  c[3] = active > 0.02
    ? mix(4.5, -0.6 + 2.2 * (wsum > 0 ? old / wsum : 0.5), smooth(0, 0.35, active))
    : hidden > 0 ? 5.5 : 6;
  c[4] = smooth(
    0.3,
    2.2,
    1.1 * noise(p[0] / 1.5e6, p[1] / 1.5e6, p[2] / 1.5e6, s + 87) + 0.6 * fbm(p, 4e5, 1, 0.6, texel, s + 88, 2e4),
  );
  lost.v = Math.min(lost.v, 0.3);
  return { h, stone: onCrust ? rubble : 1 - melt };
}
