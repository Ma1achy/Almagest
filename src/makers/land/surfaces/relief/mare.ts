import { atOnce } from '../../../../core/workers/steps';
import { asin, cos, exp, log, pow, sin } from '../../../../core/math/det';
import { Rand, cell, cells, len, noise, scale, shown, smooth, sub, type Vector3 } from '../core.ts';
import type { World } from '../worlds.ts';
import { type Crater, exposure, gatherSteps, wideCraterSteps } from './craters.ts';
import { PER_GYR } from '../../terrain/craters-law';
import { craterAngle } from '../../terrain/craters-stamp';
import { blanketBright, stirredM } from '../../terrain/history/laws';

// source: OURS, what a crater throws lies whole from its rim on, and breaks into rays farther out: no dark ring parts the two
const BEGIN = 0.95, WHOLE = 1.15, FAINT = 0.02;
interface Rayed { k: Crater; thrownM: number; stirredM: number; bright: number; reach: number; from: number; skew: number }
// source: Austin et al. 2024, how thick the ejecta of a crater lie, measured .14 (+-.06) R^.77 (+-.08) (r/R)^-2.8 (+-.1), here with the near powers .74 and 3
const thrownAt = (R: number, r: number, thrown = 0.14 * pow(R, 0.74)) => thrown / (r * r * r);
// source: Pieters et al. 1985, six radii from Copernicus 20 to 25 percent of the soil of a ray came out of the crater; ESTIMATE that the old soil stirred up with it grows with the .87th power of the way it flew
const stirredWith = (R: number, r: number) => 0.0256 * pow(R * r / 1000, 0.87);
// source: Hawke et al. 2004, rays are bright by soil of the highland or by unripe soil that what fell there dug up on the spot; ESTIMATE that half of what it dug up was unripe
const DUG_UP = 0.5;
function freshShare(R: number, r: number, deepM: number, thrown?: number): number {
  const own = thrownAt(R, r, thrown), stirred = own * stirredWith(R, r), all = own + stirred;
  // source: OURS, a sheet thinner than impacts turn the ground over gets no fresh soil from below any more
  return (own + DUG_UP * stirred) / (all + deepM) * exp(-deepM / all);
}
const RAYS = [[2.3, 0.3, 0, 31], [9, 0.55, 0.4, 32], [17, 0.6, 6, 33], [45, 0.5, 11, 34], [110, 0.45, 19, 36]] as const;
// source: craters-law.ts, strewnCraters, the noise spreads by .87 about its middle; ESTIMATE of how much more lies in a ray than beside it
const NOISE2 = 0.755, GATHERS = 1.7;
// How much of the soil the rays last asked for bared is that of their craters, the rest is of the ground they lie on.
export const bared = { own: 1 };
const known = new WeakMap<World, readonly Rayed[]>();

// source: Grier et al. 2001 survey the rays of craters of 20 km and more: those bring up soil of the highland from under the lava
export function rayed(w: World): readonly Rayed[] {
  return atOnce(raySteps(w));
}

function thrownBy(k: Crater, most = 60): Rayed {
  const years = k.n1 / PER_GYR * 1e9, deep = stirredM(years), bright = blanketBright(years);
  let reach = BEGIN;
  while (reach < most && bright * freshShare(k.R, reach, deep) > FAINT) reach *= 1.1;
  // source: Shoemaker 1962, half of all impacts come in under 45 degrees; Gault and Wedekind 1978, under some 15 they throw nothing back the way they came; ESTIMATE between the two
  const r = new Rand(k.id ^ 0x5ca1ab1e), steep = asin(Math.sqrt(r.u())) * 180 / Math.PI;
  reach = Math.min(reach, most);
  return { k, thrownM: 0.14 * pow(k.R, 0.74), stirredM: deep, bright, reach, from: 2 * Math.PI * r.u(), skew: smooth(45, 12, steep) };
}

// source: LROC WAC_EMP_643NM, calibrated, 3.8 km a pixel: bright dots of highland, some 55 in a million km2 that stand out by half and more, stand in soil that is .18 brighter 8 km out, .11 at 11 km, .06 at 15 and .03 at 19: by the law of the great rays craters of 2 to 5 km throw as much as far. ESTIMATE that what they throw is soil of the ground they stand in
const LEAST_RAYED_M = 512, MOST_RAYED_M = 2 ** 15, FLIES = 12;
// source: OURS, pages that lie side by side ask for the same craters: four rounds are kept, none narrower than 3 km
const LEAST_ROUND_M = 3000, KEPT = 4;
const kept: { w: World; c: Vector3; rad: number; least: number; all: Rayed[] }[] = [];
export function* haloSteps(w: World, c: Vector3, rad: number, texel: number): Generator<void, Rayed[]> {
  const least = Math.max(LEAST_RAYED_M, 2 / 3 * texel);
  if (!w.craters || least >= MOST_RAYED_M) return [];
  let round = kept.find(q => q.w === w && q.least <= least && len(sub(c, q.c)) + rad <= q.rad);
  if (!round) {
    const found: Crater[] = [], wide = Math.max(LEAST_ROUND_M, 1.2 * rad);
    yield* gatherSteps(c, wide, w.R, exposure(w.age), w.craters, w.seed + 901, least, found,
      { reaches: FLIES, visible: n1 => blanketBright(n1 / PER_GYR * 1e9) >= 2 * FAINT, keep: radiusM => 2 * radiusM < MOST_RAYED_M });
    round = { w, c: [...c], rad: wide, least, all: found.map(k => thrownBy(k, FLIES / 1.5)) };
    kept.unshift(round);
    if (kept.length > KEPT) kept.pop();
  }
  // source: OURS, a round made for finer pages holds smaller craters too, and a page is the same whichever was made before it
  return raysNear(round.all, c, rad).filter(({ k }) => k.R >= least);
}

export function* raySteps(w: World): Generator<void, readonly Rayed[]> {
  const held = known.get(w);
  if (held || !w.craters) return held ?? [];
  const all: Rayed[] = [];
  const wide = yield* wideCraterSteps(w, n1 => blanketBright(n1 / PER_GYR * 1e9) >= 2 * FAINT);
  for (let i = 0; i < wide.length; i++) {
    if (i % 128 === 0) yield;
    all.push(thrownBy(wide[i]!));
  }
  known.set(w, all);
  return all;
}

export const raysNear = (rays: readonly Rayed[], c: Vector3, rad: number) => rays.filter(({ k, reach }) => len(sub(k.c, c)) < rad + 1.5 * reach * k.R);

// source: Pieters et al. 1985, the rays of Copernicus are bright because soil of the highland lies on mare; Wilhelms 1987, what flew far struck in chains, patches and clusters. ESTIMATE of how many and how broken
// How much of the soil at a place is the young soil of rays.
export function raysAt(rays: readonly Rayed[], p: Vector3, seed: number, texelM: number): number {
  let old = 1, sum = 0, own = 0;
  for (const { k, thrownM, stirredM: deep, bright, reach, from, skew } of rays) {
    const limitM = 1.5 * reach * k.R;
    if (Math.abs(p[0] - k.c[0]) > limitM || Math.abs(p[1] - k.c[1]) > limitM || Math.abs(p[2] - k.c[2]) > limitM) continue;
    const way = sub(p, k.c), far = len(way) / k.R, seen = shown(6 * k.R, texelM);
    if (far < BEGIN || far > 1.5 * reach || seen === 0) continue;
    const a = craterAngle(k, way), back = cos(a - from), r = far * (1 + 0.45 * skew * back);
    const young = bright * smooth(1.5 * reach, 1.1 * reach, far) * freshShare(k.R, r, deep, thrownM) * (1 - skew * smooth(0.1, 0.85, back));
    if (young < FAINT) continue;
    sum += young; own += young / (1 + DUG_UP * stirredWith(k.R, r));
    // source: ESTIMATE from Tycho's, rays take in half of the circle at five radii and a tenth at twenty-five
    const held = Math.min(1, 2.5 / r), gathers = GATHERS * (1 - held);
    const out = log(far), bent = a + 0.03 * noise(cos(a) * 5, sin(a) * 5, 1.4 * out + k.ph, seed + 35), x = cos(bent), y = sin(bent);
    let broken = 0, spread = 0;
    for (const [n, much, runs, key] of RAYS) {
      const part = held < 1 ? shown(2 * far * k.R / n, texelM) : 0;
      if (part > 0) broken += part * much * noise(x * n, y * n, k.ph + runs * out, seed + key);
      spread += part * part * much * much;
    }
    // source: OURS, rays gather what lies between them and leave as much of it on the whole; what is narrower than a texel lies evenly in it
    const lies = held < 1 ? 1 - pow(1 - held, exp(gathers * broken - NOISE2 * gathers * gathers * spread / 2)) : 1;
    old *= 1 - seen * young * smooth(BEGIN, WHOLE, far) * lies;
  }
  bared.own = sum > 0 ? own / sum : 1;
  return 1 - old;
}

// source: Sato et al. 2017, the seas hold 3.9 percent of titanium oxide on average, up to 12.6, patchy from flow to flow: 23 percent of the soil of Apollo 11 (7.56) among that of Apollo 12 (2.81) gives as much. ESTIMATE of how wide the flows are
// How much of the lava at a place is as rich in titanium as that of Apollo 11, the rest as poor as that of Apollo 12: each flow is of one kind and ends at an edge, and the flows of one region come from one source and are alike.
export function titaniumAt(p: Vector3, seed: number): number {
  const at = scale(p, 1);
  // source: OURS, flows run into one another in tongues, and impacts have mixed their soils over some kilometres
  for (let k = 0; k < 3; k++) for (const [far, wide] of [[6e4, 2.1e5], [1.5e4, 4.5e4], [3e3, 9e3]] as const) at[k]! += far * noise(p[0] / wide + 7.3 * k, p[1] / wide, p[2] / wide, seed + 41);
  const flow = (wide: number, q: number) => { cells(at[0]! / wide, at[1]! / wide, at[2]! / wide, seed + q); const u = (cell.id >>> 20) / 4095; return u; };
  // source: ESTIMATE, a source under the crust is some 800 km wide
  const rich = smooth(-0.5, 1.5, noise(at[0]! / 8e5, at[1]! / 8e5, at[2]! / 8e5, seed + 40)), own = flow(1.7e5, 43);
  return Math.min(1, rich * (0.24 + 0.56 * flow(4.6e5, 42) + 0.35 * own) + 0.06 * own);
}

// source: Wieczorek et al. 2013, under the floors of basins next to no crust is left, under Moscoviense less than a kilometre; ESTIMATE that lava comes up where it is thin, and of how much each counts
// Whether lava could rise at the place last asked for, and how long the ground it left has been open to impacts.
export const lava = { open: 0, n1: 0, under: 0, way: 0 };
// source: Hiesinger et al. 2003, lavas came from some 4 to 1.2 Gyr ago: a basin younger than most still fills while the crust under it lets lava up, one younger than the last does not
const LAST_LAVA = exposure(1.2), AFTER = 0.9;
export const LEAST_BASIN_M = 6e4;
export function findLava(craters: readonly Crater[], p: Vector3, thin: number, most: number, seed: number): void {
  let way = thin;
  lava.n1 = most; lava.under = 0;
  if (thin > 0.2) for (const k of craters) {
    if (k.R < LEAST_BASIN_M) break;
    const reachM = 1.5 * k.R;
    if (k.n1 * AFTER < LAST_LAVA || Math.abs(p[0] - k.c[0]) > reachM || Math.abs(p[1] - k.c[1]) > reachM || Math.abs(p[2] - k.c[2]) > reachM) continue;
    const r = len(sub(p, k.c)) / k.R;
    if (r > 1.5) continue;
    way = Math.max(way, thin + Math.min(0.7, k.R / 4e5) * (1 - smooth(0.9, 1.5, r)));
    lava.n1 = Math.min(lava.n1, k.n1 * AFTER);
    lava.under = Math.max(lava.under, smooth(LEAST_BASIN_M, 1.6e5, k.R) * (1 - smooth(0.9, 1.05, r)));
  }
  // source: ESTIMATE, the crust is not equally thick from place to place, so the last lavas ended where it happened to let them
  if (way > 0.5 && way < 1.1) way += 0.1 * noise(p[0] / 1.1e5, p[1] / 1.1e5, p[2] / 1.1e5, seed + 48) + 0.025 * noise(p[0] / 3.4e4, p[1] / 3.4e4, p[2] / 3.4e4, seed + 49);
  lava.open = smooth(0.72, 0.85, way);
  lava.way = way;
}

// source: Head and Wilson 1992, lava rises to one level under a region, and its dykes come up through the broad low land and the shattered floors of basins; ESTIMATE, a hollow in land that stands higher fills only as far as the lava finds a way aside: near the shore into the bays and craters, 80 m above it hardly at all
export const lavaShort = (overM: number, flow = lava): number => 9000 * Math.min(0, flow.way - 0.8) + (2 * Math.min(0, overM) + 22 * Math.min(0, overM + 80)) * (1 - flow.under);
// source: ESTIMATE, a way so narrow that no crater is deep enough for its lava
export const LEAST_WAY = 0.3;
// source: Solomon and Head 1980, the seas bent the crust under their load down; ESTIMATE, floating whole it would sink by 3.1 / (3.3 - 3.1) of their depth, and the stiff crust let it go three times as deep as it lay, to some 600 m
export const sunkUnder = (overM: number, flow = lava): number => 3 * Math.min(200, Math.max(0, overM)) * (1 - flow.under) * flow.open;

// source: Plescia and Golombek 1986, wrinkle ridges of the seas are broad low swells some kilometres wide with a narrow crooked ridge on them, together 100 to 200 m high; ESTIMATE of how far apart they run and where they break off
export function wrinkle(p: Vector3, texel: number, seed: number): number {
  if (shown(1e4, texel) === 0) return 0;
  const line = noise(p[0] / 1.6e5, p[1] / 1.6e5, p[2] / 1.6e5, seed + 70), aside = 7e4 * line;
  if (Math.abs(aside) > 7e3) return 0;
  const runs = smooth(-0.15, 0.25, noise(p[0] / 6e4, p[1] / 6e4, p[2] / 6e4, seed + 71));
  if (runs <= 0) return 0;
  const ridge = shown(1600, texel);
  const crooked = ridge === 0 ? 0 : aside - 1500 * noise(p[0] / 9e3, p[1] / 9e3, p[2] / 9e3, seed + 72) - 500 * noise(p[0] / 2.5e3, p[1] / 2.5e3, p[2] / 2.5e3, seed + 73);
  return runs * (70 * shown(1e4, texel) * smooth(7e3, 1e3, Math.abs(aside)) + 90 * ridge * smooth(900, 0, Math.abs(crooked)));
}

// source: Huang et al., Heterogeneous impact transport on the Moon, as Eos sums it up, soil of the highland makes up a fifth of that of the seas even far from it: our soils of the seas were taken there and hold it already. ESTIMATE of how much more there is where the lava is thin and its shore near, and of how patchy
export function dustShare(deepM: number, p: Vector3, seed: number): number {
  const patchy = 0.8 * noise(p[0] / 1.6e5, p[1] / 1.6e5, p[2] / 1.6e5, seed + 46) + 0.5 * noise(p[0] / 4.3e4, p[1] / 4.3e4, p[2] / 4.3e4, seed + 47);
  return Math.min(0.6, 0.3 * exp(-Math.max(0, deepM) / 350) * exp(patchy - 0.34));
}

// source: Huang et al., Heterogeneous impact transport on the Moon, as Eos sums it up: impacts mix mare and highland soil over 4 to 5 km at their border;
// its height there comes from the slope of the shore, a few hundredths: ESTIMATE 120 m, and the mixing is patchy
const MIXED_M = 120;
export const soilShare = (aboveM: number, p: Vector3, seed: number) =>
  smooth(-MIXED_M, MIXED_M, aboveM + 65 * noise(p[0] / 7e3, p[1] / 7e3, p[2] / 7e3, seed + 44) + 35 * noise(p[0] / 1.9e3, p[1] / 1.9e3, p[2] / 1.9e3, seed + 45));
