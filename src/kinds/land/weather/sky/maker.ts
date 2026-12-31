import { madeRecord } from '../../../../core/loading/maker-request';
import { direction, faceOf } from '../../../../core/math/geometry/cube';
import { add, dot, scale, unit, type Vector3 } from '../../../../core/math/vec';
import type { SkySeen } from '../../../../engine/render/volume/clouds/gives';
import type { CloudPageInput, CloudSkyInput, CloudVolInput, CloudVoxInput } from '../../../../engine/render/volume/clouds/pack';
import type { Core } from '../core';
import { GLOBE_WIDE, type WeatherGlobe } from './globe';
import type { DepthPlan, PagePlan, SkyPlan, TowerPlan } from './plan';

const LIVING_WORLD = 0, TOP_KM = 19;
const SEED_WORDS = 6;
// source: OURS, one drift for the texture of all clouds within an eighth of a radian, so that a moving eye finds them where they were
const DRIFT_CELLS = 8;

// source: cloud/planet-clouds-4 sheets4.sh, a box of storms ends 9 km beyond the last one it grows
const EDGE_KM = 9;
// source: ESTIMATE, a tower and those that follow it stand within so many of its widths, and its top swells over the level it rises to
const FOLLOWERS = 3, SWELL_KM = 1.5, FINEST_KM = 0.06;

export interface SkyWorld { readonly globe: WeatherGlobe; readonly hours: number; readonly spinRadS: number; readonly gravityMS2: number }
export interface LitSky extends SkySeen { readonly sun: Vector3 }

function words(core: Core): Float32Array<ArrayBuffer> {
  return new Float32Array(core.memory.buffer, core.at(), core.size()).slice();
}

const vectorAt = (values: Float32Array, at: number): Vector3 => [values[at]!, values[at + 1]!, values[at + 2]!];

function put(core: Core, ...parts: readonly Float32Array[]) {
  let at = core.room(parts.reduce((sum, part) => sum + part.length, 0));
  for (const part of parts) {
    new Float32Array(core.memory.buffer, at, part.length).set(part);
    at += part.byteLength;
  }
}

function broadly(up: Vector3): Vector3 {
  const { face, u, v } = faceOf(up), snap = (x: number) => (Math.floor(x * DRIFT_CELLS) + 0.5) / DRIFT_CELLS;
  return direction(face, snap(u), snap(v));
}

/** A box no larger than its storm, with the words of the whole one spent on finer cells. */
export function boxOf({ halfKm, cells, topKm }: TowerPlan, storm: { readonly wideKm: number; readonly topKm: number }): TowerPlan {
  const half = Math.min(halfKm, EDGE_KM + FOLLOWERS * storm.wideKm), top = Math.min(topKm, storm.topKm + SWELL_KM);
  const finer = Math.cbrt(cells ** 3 * topKm / halfKm * half / top);
  return { halfKm: half, topKm: top, cells: 8 * Math.floor(Math.min(finer, 2 * half / FINEST_KM) / 8) };
}

export class SkyMaker {
  private readonly radiusKm: number;
  private billows?: Float32Array;

  constructor(private readonly core: Core, private readonly world: SkyWorld) {
    this.radiusKm = world.globe.radiusM / 1000;
  }

  get radiusM() { return this.world.globe.radiusM; }

  private along({ up, ahead }: SkySeen, km: number): Vector3 {
    const level = add(ahead, up, -dot(ahead, up)), length = Math.hypot(...level);
    if (!(length > 1e-6) || !km) return up;
    const turn = km / this.radiusKm;
    return unit(add(scale(up, Math.cos(turn)), level, Math.sin(turn) / length));
  }

  private open(seen: SkySeen, plan: SkyPlan) {
    const { core, world: { globe, hours, spinRadS, gravityMS2 } } = this;
    core.like(globe.radiusM, spinRadS, gravityMS2, globe.surfacePressurePa, 0);
    put(core, globe.history, globe.land);
    madeRecord(core.sky(LIVING_WORLD, GLOBE_WIDE, plan.fineWide, hours), 'the weather of a globe');
    madeRecord(core.fine_about(...seen.up, plan.fineReachKm), 'the weather about an eye');
  }

  private grown(centre: Vector3, { halfKm, cells, topKm }: TowerPlan, nearKm: number, farKm: number, storms: boolean): number {
    const { core } = this;
    madeRecord(core.vox_grow(...centre, halfKm, cells, topKm, nearKm, farKm, storms ? 0 : 0.035, Number(storms)), 'grown clouds');
    return core.size() ? words(core)[0]! : 0;
  }

  private nearestStorm(seen: SkySeen, reachKm: number): { at: Vector3; wideKm: number; topKm: number } | undefined {
    const { core } = this;
    madeRecord(core.storm_seeds(...seen.up, reachKm), 'storms about an eye');
    const seeds = words(core);
    let best: { at: Vector3; wideKm: number; topKm: number } | undefined, most = 0;
    for (let i = 0; i < seeds.length; i += SEED_WORDS) {
      const at = vectorAt(seeds, i), wideKm = seeds[i + 3]!;
      const awayKm = this.radiusKm * Math.acos(Math.min(1, dot(at, seen.up)));
      const seenWide = wideKm / Math.max(awayKm, 10);
      if (seenWide > most) { most = seenWide; best = { at, wideKm, topKm: seeds[i + 5]! }; }
    }
    return best;
  }

  private voxels(count: number): CloudVoxInput[] {
    const { core } = this;
    return Array.from({ length: count }, (_, i) => {
      const read = (part: number) => { madeRecord(core.vox_data(i, part), 'grown clouds'); return words(core); };
      const rawPairs = read(0), foot = read(1), place = read(2);
      return { c: unit(vectorAt(place, 0)), halfKm: place[9]!, cellKm: place[10]!, nx: place[11]!, nz: place[12]!, rawPairs, foot };
    });
  }

  private pages(seen: SkySeen, plans: readonly PagePlan[]): CloudPageInput[] {
    const { core } = this, laid = plans.map(plan => ({ ...plan, c: this.along(seen, plan.aheadKm) }));
    for (const { c, halfKm, size } of laid) madeRecord(core.lay(...c, halfKm, size), 'a page of clouds');
    return laid.map(({ c, halfKm, size }, index) => {
      madeRecord(core.packed(index, 0, size), 'a packed page of clouds');
      const page = new Uint32Array(words(core).buffer);
      madeRecord(core.spans(index), 'the clear heights of a page');
      return { c, halfKm, size, words: page, spans: words(core) };
    });
  }

  private depth(seen: LitSky, { halfKm, cells, levels, topKm, aheadKm }: DepthPlan): CloudVolInput {
    const { core } = this, c = this.along(seen, aheadKm);
    madeRecord(core.sunvol_build(...c, halfKm, cells, levels, topKm, ...seen.sun), 'the depth toward the star');
    return { c, halfKm, nx: cells, nz: levels, topKm, depths: words(core) };
  }

  make(seen: LitSky, plan: SkyPlan): CloudSkyInput {
    const { core } = this;
    this.open(seen, plan);
    madeRecord(core.bare(), 'a bare sky');
    madeRecord(core.vox_clear(), 'a bare sky');
    let grown = 0;
    const storm = plan.storms && this.nearestStorm(seen, plan.storms.reachKm);
    if (plan.heaps) grown += Number(this.grown(seen.up, plan.heaps, 0.9 * plan.heaps.halfKm, 0, false) >= 0);
    if (plan.storms && storm) {
      const box = boxOf(plan.storms, storm);
      grown += Number(this.grown(storm.at, box, 0, box.halfKm - EDGE_KM, true) >= 0);
    }
    const vox = this.voxels(grown);
    const sheets = this.pages(seen, plan.pages);
    const lit = dot(seen.up, seen.sun) > -0.1;
    const vols = lit ? plan.depths.map(depth => this.depth(seen, depth)) : [];
    madeRecord(core.flow(...broadly(seen.up)), 'the drift of clouds');
    const flowKmH = vectorAt(words(core), 0);
    if (!this.billows) { core.lumps(); this.billows = words(core); }
    return { radiusKm: this.radiusKm, topKm: TOP_KM, hours: this.world.hours, eyeDir: seen.up, flowKmH,
      starDir: seen.sun, quality: 1, lean: true, drawClouds: true, shafts: true, sheets, billows: this.billows, vox, vols };
  }
}
