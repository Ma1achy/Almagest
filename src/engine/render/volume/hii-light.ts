import type { Region, Lit, HiiScene, HiiLight } from './scene/hii';
import type { Vector3 } from './tree/residency';
import { HA_PER_PHOTON } from '../../../makers/cosmos/galaxy/physics/gas/light/ionisation';
import { haPerMillionLsunR, NEBULA_LOG_AGE } from '../../../makers/cosmos/galaxy/spectrum/spectra';
import type { GalaxyStructureContext } from '../../../makers/cosmos/galaxy/subsystems/galaxy-field';
import { sceneDust, sceneField } from '../../../makers/cosmos/galaxy/physics/gas/birthplace';
import { discMean, clusterStars, frontReach, birthCloud, sourceSpread, birthGas, leakedPhotons, lineMix, CLUSTER_PC } from '../../../makers/cosmos/galaxy/scene/regions/hii-clusters';
import { spitzer } from '../../../makers/cosmos/galaxy/physics/nebular/regions/front';
import { DIG_REACH_KPC, digKernel, DIG_HEIGHT_KPC } from '../../../makers/cosmos/galaxy/physics/dust/gas/grid/maps';

export const VT_HII_ALL = 32768;
export const ABSORBED = 0.75;
export function regionScore(r: Pick<Region, 'c' | 'radius' | 'pc'>, eye: Vector3) {
  const size = Math.max(r.radius, r.c.gather?.radius ?? 0), c = r.c.centre, d = Math.max(size, r.pc * Math.hypot(c[0] - eye[0], c[1] - eye[1], c[2] - eye[2]));
  return size * Math.sqrt(r.c.q / 1e49) / (d * d);
}
export function rowShares(scores: Float64Array, most: number): Float32Array {
  if (scores.length <= most) return new Float32Array(scores.length).fill(1);
  const cut = Float64Array.from(scores).sort()[scores.length - most - 1]!;
  return Float32Array.from(scores, s => { const t = Math.min(1, Math.max(0, 2 * (s / cut - 1))); return t * t * (3 - 2 * t); });
}
export const LINE = HA_PER_PHOTON * 1e49 / haPerMillionLsunR(NEBULA_LOG_AGE, 0);
export interface GalaxyRegions { all: Lit[]; regions: Region[]; leaked: number }
export function* galaxyRegions({ ctx, kept }: { ctx: GalaxyStructureContext; kept: number }, system: number): Generator<void, GalaxyRegions> {
  const regions: Region[] = [], all: Lit[] = [];
  if (!ctx.hii || !ctx.gas) return { all, regions, leaked: 0 };
  const faintest = faintestDrawn(ctx.hii.clusters.map(c => c.q));
  const pc = 1000 * ctx.gas.kpcPerUnit, dust = sceneDust(ctx), field = sceneField(dust), mean = discMean(ctx, ctx.gas);
  for (const c of ctx.hii.clusters) {
    yield;
    const lit: Lit = { c, system, pc, stars: ctx.gas.ionised.mappedStars * c.massMsun / ctx.hii.mass, core: ctx.params.enableCameraStars === false ? 1 : 1 - clusterStars(c, ctx.params.seed >>> 0, pc).share, rMax: frontReach(c), radius: spitzer(c.q, 100, c.ageMyr) };
    all.push(lit);
    if (c.q >= faintest) regions.push({ ...lit, cloud: birthCloud(c, pc, field, mean, kept), kept, out: 0, halo: 0, near: 0, scatters: 0, row: -1, share: 0, plane: dust.plane(c.centre[0], c.centre[1]), spread: sourceSpread(c, pc), slot: null, map: 0,
      gas: () => birthGas(c, pc, field, mean, kept).density, seed: ctx.params.seed >>> 0, crafted: ctx.params.craftedGas === true, live: ctx.params.liveEddies !== false });
  }
  const reaches = lightReach(all), halos = yield* haloLight(all, reaches), at = new Map(all.map((r, i) => [r.c, i]));
  for (const r of regions) {
    yield;
    const i = at.get(r.c)!; r.out = reaches[i]!; r.halo = halos[i]!;
    r.near = leakedPhotons(r.c) * nearShare(r.out) * haloKept(r, r.out, r.halo);

    r.scatters = (r.stars + (r.c.around ?? 0)) * Math.min(1, Math.max(0, 8 / 15 * r.out - hiiLit(r)) / 500);
  }
  return { all, regions, leaked: all.reduce((a, r) => a + leakedPhotons(r.c), 0) };
}
export const faintestDrawn = (light: number[]) => light.length > VT_HII_ALL ? light.sort((a, b) => b - a)[VT_HII_ALL - 1]! * (1 + 1e-12) : 0;
export function summed(r: Lit, own: boolean): RegionLight {
  const m = lineMix(r.c), g = r.c.gather, used = 0.7 * r.c.q / 1e49 * ABSORBED * LINE;
  return { at: r.c.centre, light: [m.high * used, used, m.low * used, m.rim * used, r.stars * r.core], radius: r.radius / r.pc, core: CLUSTER_PC / r.pc, own,
    from: Math.max(Math.min(r.rMax, 4 * r.radius) / 3, g ? 0.12 * g.reach : 0, r.c.cloudGas ? 1e30 : 0) / r.pc };
}
export function hiiLight({ leaked, regions }: Pick<HiiScene, 'leaked' | 'regions'>): HiiLight[] {
  return leaked.map((total, system) => {
    let near = 0, light = 0, reach = 0, n = 0;
    for (const r of regions) if (r.system === system) { near += r.share * r.near; light += r.share * r.scatters; reach += r.out; n++; }
    return { near: near / Math.max(total, 1), reach: reach / Math.max(n, 1), light };
  });
}
// source: Hydrogen in a swept wall is a third of the front's radius times the cloud's 100 cm^-3, on the four fifths of the sky it covers.
export const WALL_TAU = 0.8 * 100 / 3;
function lightReach(regions: Lit[]) {
  const of = new Map<number, { total: number; area: number }>();
  for (const o of regions) { const g = of.get(o.system) ?? { total: 0, area: 0 }; g.total += o.stars; g.area += o.stars * ((o.c.centre[0] * o.pc) ** 2 + (o.c.centre[1] * o.pc) ** 2); of.set(o.system, g); }
  return regions.map(r => { const g = of.get(r.system)!; return Math.min(700, Math.max(1.5 * hiiLit(r), 2 * Math.sqrt(r.stars * g.area / g.total / g.total))); });
}
const hiiLit = (r: Lit) => 1.3 * Math.min(2.6 * r.radius, 1.2 * r.rMax);
const nearShare = (R: number) => 1 - Math.exp(-R / (1000 * DIG_REACH_KPC));
function haloKept(r: Lit, R: number, light: number) {
  const soft = (0.925 * hiiLit(r)) ** 2 / 4 + 1, n = 200;
  let all = 0, kept = 0;
  for (let k = 0; k < n; k++) {
    const d2 = ((k + 0.5) / n * R) ** 2, w = light * (1 - d2 / R ** 2) ** 2, x = w / (d2 + soft);
    all += w; kept += x / (1 + x / 20) * d2;
  }
  return kept / all;
}
function* haloLight(regions: Lit[], reach: number[]): Generator<void, number[]> {
  const out: number[] = [];
  for (const [i, r] of regions.entries()) {
    yield;

    let column = 0;
    for (const o of regions) if (o.system === r.system) column += leakedPhotons(o.c)
      * digKernel((((o.c.centre[0] - r.c.centre[0]) ** 2 + (o.c.centre[1] - r.c.centre[1]) ** 2) * r.pc ** 2) / 1e6, DIG_REACH_KPC) / 1e6;
    const R = reach[i]!;
    out.push(nearShare(R) * leakedPhotons(r.c) / (4 * Math.PI * R * 8 / 15) / (column / (2000 * DIG_HEIGHT_KPC)));
  }
  return out;
}
export interface RegionLight {
  at: Vector3;

  light: [number, number, number, number, number];

  radius: number; core: number;

  from: number;

  own: boolean;
}
