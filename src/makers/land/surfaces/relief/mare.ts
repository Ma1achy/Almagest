import { atOnce } from '../../../../core/workers/steps';
import { asin, cos, exp, hypot, log, pow, sin } from '../../../../core/math/det';
import { dot, len, mix, noise, Rand, shown, smooth, sub, type Vector3 } from '../core.ts';
import { WORLD_FIELDS, type World } from '../worlds.ts';
import { type Crater, exposure, gatherSteps, wideCraterSteps } from './craters.ts';
import { PER_GYR } from '../../terrain/craters-law';
import { craterAxes } from '../../terrain/craters-stamp';
import { blanketBright, stirredM } from '../../terrain/history/laws';

// source: OURS, what a crater throws lies whole from its rim on, and breaks into rays farther out: no dark ring parts the two
const BEGIN = 0.95, WHOLE = 1.15, FAINT = 0.02;
interface Rayed { k: Crater; thrownM: number; stirredM: number; bright: number; reach: number; from: number; skew: number; fades: number }
// source: Austin et al. 2024, how thick the ejecta of a crater lie, measured .14 (+-.06) R^.77 (+-.08) (r/R)^-2.8 (+-.1), here with the near powers .74 and 3
const thrownAt = (R: number, r: number, thrown = 0.14 * pow(R, 0.74)) => thrown / (r * r * r);
// source: Pieters et al. 1985, six radii from Copernicus 20 to 25 percent of the soil of a ray came out of the crater; ESTIMATE that the old soil stirred up with it grows with the .87th power of the way it flew
const stirredWith = (R: number, r: number) => 0.0256 * pow(R * r / 1000, 0.87);
// source: Hawke et al. 2004, rays are bright by soil of the highland or by unripe soil that what fell there dug up on the spot; ESTIMATE that half of what it dug up was unripe
const DUG_UP = 0.5;
function freshShare(R: number, r: number, deepM: number, thrown?: number, mixed = stirredWith(R, r)): number {
  const own = thrownAt(R, r, thrown), stirred = own * mixed, all = own + stirred;
  // source: OURS, a sheet thinner than impacts turn the ground over gets no fresh soil from below any more
  return (own + DUG_UP * stirred) / (all + deepM) * exp(-deepM / all);
}
const RAYS = [[1.2, 0.45, 0, 37], [2.6, 0.6, 0, 31], [9, 0.55, 0.4, 32], [17, 0.6, 6, 33], [45, 0.5, 11, 34], [110, 0.45, 19, 36]] as const;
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
  // source: Shoemaker 1962, half of all impacts come in under 45 degrees; Gault and Wedekind 1978, as later laboratory work sums them up, what they throw leans forward from 30 to 45 degrees down and leaves a zone bare behind under some 20 to 25
  const r = new Rand(k.id ^ 0x5ca1ab1e), steep = asin(Math.sqrt(r.u())) * 180 / Math.PI;
  // source: OURS, soil that is followed no farther than `most` would end there at an edge
  const fades = reach < most ? 0.95 : 0.65;
  reach = Math.min(reach, most);
  return { k, thrownM: 0.14 * pow(k.R, 0.74), stirredM: deep, bright, reach, from: 2 * Math.PI * r.u(), skew: smooth(50, 18, steep), fades };
}

// source: LROC WAC_EMP_643NM, calibrated, 3.8 km a pixel: bright dots of highland, some 55 in a million km2 that stand out by half and more, stand in soil that is .18 brighter 8 km out, .11 at 11 km, .06 at 15 and .03 at 19: by the law of the great rays craters of 2 to 5 km throw as much as far. ESTIMATE that what they throw is soil of the ground they stand in
const LEAST_RAYED_M = 512, MOST_RAYED_M = 2 ** 15, FLIES = 12;
// source: OURS, the parts of a page and pages side by side ask for the same craters: four rounds are kept, none narrower than 3 km
const LEAST_ROUND_M = 3000, KEPT = 4;
const kept: { w: World; c: Vector3; rad: number; least: number; all: Rayed[] }[] = [];
export function* haloSteps(w: World, c: Vector3, rad: number, texel: number, page: { c: Vector3; rad: number } = { c, rad }): Generator<void, Rayed[]> {
  const least = Math.max(LEAST_RAYED_M, 2 / 3 * texel);
  if (!w.craters || least >= MOST_RAYED_M) return [];
  let round = kept.find(q => q.w === w && q.least <= least && len(sub(c, q.c)) + rad <= q.rad);
  if (!round) {
    const found: Crater[] = [], holds = len(sub(c, page.c)) + rad <= page.rad, mid = holds ? page.c : c, wide = Math.max(LEAST_ROUND_M, holds ? page.rad : rad);
    yield* gatherSteps(mid, wide, w.R, exposure(w.age), w.craters, w.seed + 901, least, found,
      { reaches: FLIES, visible: n1 => blanketBright(n1 / PER_GYR * 1e9) >= 2 * FAINT, keep: radiusM => 2 * radiusM < MOST_RAYED_M });
    round = { w, c: [...mid], rad: wide, least, all: found.map(k => thrownBy(k, FLIES / 1.5)) };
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

export const raysNear = (rays: readonly Rayed[], c: Vector3, rad: number) => rays.filter(one => len(sub(one.k.c, c)) < rad + limitOf(one));
// source: geometry, of the way r below: what flew back from a shallow impact fell shorter, and no farther than half as far again
const limitOf = ({ k, reach, skew }: Rayed) => Math.min(1.5, 1 / (1 - 0.45 * skew)) * reach * k.R;

// source: Pieters et al. 1985, the rays of Copernicus are bright because soil of the highland lies on mare; Wilhelms 1987, what flew far struck in chains, patches and clusters. ESTIMATE of how many and how broken
// How much of the soil at a place is the young soil of rays.
export function raysAt(rays: readonly Rayed[], p: Vector3, seed: number, texelM: number): number {
  let old = 1, sum = 0, own = 0;
  for (const one of rays) {
    const { k, thrownM, stirredM: deep, bright, from, skew, fades } = one;
    const limitM = limitOf(one);
    if (Math.abs(p[0] - k.c[0]) > limitM || Math.abs(p[1] - k.c[1]) > limitM || Math.abs(p[2] - k.c[2]) > limitM) continue;
    const way = sub(p, k.c), far = len(way) / k.R, seen = shown(6 * k.R, texelM);
    if (far < BEGIN || far * k.R > limitM || seen === 0) continue;
    const { east, north } = craterAxes(k), e = dot(way, east), n = dot(way, north), flat = 1 / (hypot(e, n) || 1), ca = e * flat, sa = n * flat;
    const back = skew > 0 ? ca * cos(from) + sa * sin(from) : 0, r = far * (1 + 0.45 * skew * back), mixed = stirredWith(k.R, r);
    const young = bright * smooth(limitM, fades * limitM, far * k.R) * freshShare(k.R, r, deep, thrownM, mixed) * (1 - Math.min(1, 1.25 * skew) * smooth(0.15, 0.7, back));
    if (young < FAINT) continue;
    sum += young; own += young / (1 + DUG_UP * mixed);
    // source: ESTIMATE from Tycho's, rays take in half of the circle at five radii and a tenth at twenty-five
    // source: ESTIMATE, from a radius beyond the rim on even the whole sheet is thicker on one side than on the other
    const held = Math.min(1 - 0.35 * smooth(1, 2.2, r), 2.5 / r);
    let lies = 1;
    if (held < 1) {
      const out = log(far), aside = 0.03 * noise(ca * 5, sa * 5, 1.4 * out + k.ph, seed + 35), x = ca - aside * sa, y = sa + aside * ca, gathers = GATHERS * (1 - held);
      let broken = 0, spread = 0;
      for (const [n, much, runs, key] of RAYS) {
        const part = shown(2 * far * k.R / n, texelM) * much;
        if (part > 0) broken += part * noise(x * n, y * n, k.ph + runs * out, seed + key);
        spread += part * part;
      }
      // source: OURS, rays gather what lies between them and leave as much of it on the whole; what is narrower than a texel lies evenly in it
      lies = 1 - pow(1 - held, exp(gathers * broken - NOISE2 * gathers * gathers * spread / 2));
    }
    old *= 1 - seen * young * smooth(BEGIN, WHOLE, far) * lies;
  }
  bared.own = sum > 0 ? own / sum : 1;
  return 1 - old;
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
  for (const k of craters) {
    if (k.R < LEAST_BASIN_M) break;
    // source: OURS, the crust under its middle tells whether lava rose in a basin: asked for place by place, half of one stood five kilometres under the lava of the other
    if ((k.thin ?? thin) <= 0.2) continue;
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
const lavaShort = (overM: number, flow = lava): number => 9000 * Math.min(0, flow.way - 0.8) + (2 * Math.min(0, overM) + 22 * Math.min(0, overM + 80)) * (1 - flow.under);
// source: OURS, over the land of the region, not over each hill: lava finds its way round a hill
export const overLand = (m: Float64Array): number => m[WORLD_FIELDS.sand]! - m[WORLD_FIELDS.h]!;
export const levelOver = (m: Float64Array): number => m[WORLD_FIELDS.sand]! + lavaShort(overLand(m));
// source: ESTIMATE, a way so narrow that no crater is deep enough for its lava
export const LEAST_WAY = 0.3;
// source: Solomon and Head 1980, the seas bent the crust under their load down; ESTIMATE, floating whole it would sink by 3.1 / (3.3 - 3.1) of their depth, and the stiff crust let it go three times as deep as it lay, to some 600 m
export const sunkUnder = (overM: number, flow = lava): number => 3 * Math.min(200, Math.max(0, overM)) * (1 - flow.under) * flow.open;

// source: Plescia and Golombek 1986, wrinkle ridges of the seas are broad low swells some kilometres wide with a narrow crooked ridge on them, together 100 to 200 m high; Tariq et al. 2023, 26,455 km of them on the Moon, some parallel, some alone and some in rings round the middle of a basin, where the load of the lava bends it in; ESTIMATE of how far apart they run, of where the rings lie and where they break off
export function wrinkle(p: Vector3, texel: number, seed: number, craters: readonly Crater[]): number {
  if (shown(1e4, texel) === 0) return 0;
  // source: LOLA, ldem_64 under a sun 4 degrees high, Oceanus Procellarum from 300 to 310 degrees east: ridges wind by some kilometres over some tens, part and meet, three to five of them on 300 km
  const winds = 5500 * noise(p[0] / 3.1e4, p[1] / 3.1e4, p[2] / 3.1e4, seed + 76) + 2200 * noise(p[0] / 1.1e4, p[1] / 1.1e4, p[2] / 1.1e4, seed + 77);
  let alone = 1, h = 0;
  for (const k of craters) {
    if (k.R < LEAST_BASIN_M) break;
    const way = sub(p, k.c), far = len(way) / k.R;
    if (far > 1.1) continue;
    const { east, north } = craterAxes(k);
    alone = smooth(0.9, 1.1, far);
    h = swell((far - 0.62 - 0.07 * noise(1.9 * dot(way, east) / k.R, 1.9 * dot(way, north) / k.R, k.ph, seed + 74)) * k.R + winds, p, texel, seed);
    break;
  }
  for (const [wide, key, high] of [[1.6e5, 70, 1], [1.05e5, 75, 0.7]] as const) h = Math.max(h, high * (0.35 + 0.65 * alone) * swell(0.6 * wide * noise(p[0] / wide, p[1] / wide, p[2] / wide, seed + key) + winds * (key === 70 ? 1 : -0.8), p, texel, seed + key));
  return h;
}

function swell(aside: number, p: Vector3, texel: number, seed: number): number {
  if (Math.abs(aside) > 6e3) return 0;
  const runs = smooth(-0.3, 0.4, noise(p[0] / 5e4, p[1] / 5e4, p[2] / 5e4, seed + 71));
  if (runs <= 0) return 0;
  const ridge = shown(1600, texel);
  const crooked = ridge === 0 ? 0 : aside - 1500 * noise(p[0] / 9e3, p[1] / 9e3, p[2] / 9e3, seed + 72) - 500 * noise(p[0] / 2.5e3, p[1] / 2.5e3, p[2] / 2.5e3, seed + 73);
  return runs * (110 * shown(1e4, texel) * smooth(2500 + 3500 * runs, 500, Math.abs(aside)) + 90 * ridge * smooth(900, 0, Math.abs(crooked)));
}

// source: LROC WAC_EMP_643NM, calibrated, measured here along the shores between 0 and 90 degrees east: of the highland's brightness over the sea's, the sea has a third at 3 km from its shore, a fourth at 8, a fifth at 20 and a seventh at 50, and the land lacks nearly as much. The floor of the sea falls off by some .06, and the hills of the land rise several times as steeply;
// Huang et al., Heterogeneous impact transport on the Moon, as Eos sums it up: impacts throw the soil of each over the other. ESTIMATE of how patchy
const SHORE_M = 180, LAND_M = 700, FADES = 0.45;
export function soilOfSea(deepM: number, p: Vector3, seed: number): number {
  const patchy = 0.3 * noise(p[0] / 4.3e4, p[1] / 4.3e4, p[2] / 4.3e4, seed + 47) + 0.12 * noise(p[0] / 7e3, p[1] / 7e3, p[2] / 7e3, seed + 46);
  const edge = deepM + 60 * noise(p[0] / 1.9e3, p[1] / 1.9e3, p[2] / 1.9e3, seed + 45), off = Math.abs(edge) / (edge > 0 ? SHORE_M : LAND_M), from = 0.5 * pow(1 + off, -FADES);
  const strange = from * mix(1, exp(patchy - 0.04), smooth(0, 1, off));
  return edge > 0 ? 1 - Math.min(0.5, strange) : Math.min(0.5, strange) * smooth(-3000, -500, edge);
}
