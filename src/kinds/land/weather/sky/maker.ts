import { madeRecord } from '../../../../core/loading/maker-request';
import { direction, faceOf } from '../../../../core/math/geometry/cube';
import { add, dot, scale, unit, type Vector3 } from '../../../../core/math/vec';
import type { SkySeen } from '../../../../engine/render/volume/clouds/gives';
import { CLOUD_VOX_MAX, type CloudPageInput, type CloudSkyInput, type CloudVolInput, type CloudVoxInput } from '../../../../engine/render/volume/clouds/pack';
import type { Layer } from './layer';
import { GLOBE_WIDE, type WeatherGlobe } from './globe';
import type { DepthPlan, PagePlan, SkyPlan, TowerPlan } from './plan';

const LIVING_WORLD = 0, TOP_KM = 19;
const SEED_WORDS = 6;
// source: kinds/land/weather/rust/src/noise.rs, the block of noise has so many cells a side
const BILLOW_SIDE = 128;
// source: OURS, one drift for the texture of all clouds within an eighth of a radian, so that a moving eye finds them where they were
const DRIFT_CELLS = 8;

// source: cloud/planet-clouds-4 sheets4.sh, a box of storms ends 9 km beyond the last one it grows
const EDGE_KM = 9;
// source: ESTIMATE, a tower and those that follow it stand within so many of its widths, and its top swells over the level it rises to
const FOLLOWERS = 3, SWELL_KM = 3, FINEST_KM = 0.06, NEAREST_KM = 10;

export interface SkyWorld { readonly globe: WeatherGlobe; readonly hours: number; readonly spinRadS: number; readonly gravityMS2: number }
export interface LitSky extends SkySeen { readonly sun: Vector3 }

function words(core: Layer['core']): Float32Array<ArrayBuffer> {
  return new Float32Array(core.memory.buffer, core.at(), core.size()).slice();
}

const vectorAt = (values: Float32Array, at: number): Vector3 => [values[at]!, values[at + 1]!, values[at + 2]!];

function put(core: Layer['core'], ...parts: readonly Float32Array[]) {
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

interface Storm { readonly at: Vector3; readonly wideKm: number; readonly topKm: number; readonly awayKm: number }
const STORMS_GROWN = CLOUD_VOX_MAX - 1;
// source: OURS, a storm gains by growing as it looks wide, and as wide as a texel of the page about it looks
const gain = ({ wideKm, awayKm }: Storm) => wideKm / Math.max(awayKm, NEAREST_KM) ** 2;

export function boxesOf({ halfKm, cells, topKm }: TowerPlan, storms: readonly Pick<Storm, 'wideKm' | 'topKm' | 'awayKm'>[]): TowerPlan[] {
  const boxes = storms.map(({ wideKm, topKm: storm, awayKm }) => ({ halfKm: Math.min(halfKm, EDGE_KM + FOLLOWERS * wideKm), topKm: Math.min(topKm, storm + SWELL_KM), awayKm: Math.max(awayKm, NEAREST_KM) }));
  const words = cells ** 3 * topKm / (2 * halfKm), asked = boxes.reduce((sum, box) => sum + (2 * box.halfKm) ** 2 * box.topKm / box.awayKm ** 3, 0);
  return boxes.map(({ awayKm, ...box }) => ({ ...box, cells: 8 * Math.floor(2 * box.halfKm / Math.max(FINEST_KM, awayKm * Math.cbrt(asked / words)) / 8) }));
}

export class SkyMaker {
  private readonly radiusKm: number;
  private readonly core: Layer['core'];

  constructor(private readonly layer: Layer, private readonly world: SkyWorld) {
    this.core = layer.core;
    this.radiusKm = world.globe.radiusM / 1000;
  }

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

  private stormsAbout(seen: SkySeen, reachKm: number): Storm[] {
    const { core } = this;
    madeRecord(core.storm_seeds(...seen.up, reachKm), 'storms about an eye');
    const seeds = words(core), away = (a: Vector3, b: Vector3) => this.radiusKm * Math.acos(Math.min(1, dot(a, b)));
    const all = Array.from({ length: seeds.length / SEED_WORDS }, (_, i): Storm => {
      const at = vectorAt(seeds, SEED_WORDS * i);
      return { at, wideKm: seeds[SEED_WORDS * i + 3]!, topKm: seeds[SEED_WORDS * i + 5]!, awayKm: away(at, seen.up) };
    }).sort((a, b) => gain(b) - gain(a));
    const grown: Storm[] = [];
    for (const storm of all) if (grown.length < STORMS_GROWN && !grown.some(({ at, wideKm }) => away(at, storm.at) < FOLLOWERS * wideKm)) grown.push(storm);
    return grown;
  }

  private voxels(count: number): CloudVoxInput[] {
    const { core } = this;
    return Array.from({ length: count }, (_, i) => {
      const read = (part: number) => { madeRecord(core.vox_data(i, part), 'grown clouds'); return words(core); };
      const rawPairs = read(0), foot = read(1), place = read(2);
      return { c: unit(vectorAt(place, 0)), halfKm: place[9]!, cellKm: place[10]!, nx: place[11]!, nz: place[12]!, rawPairs, foot };
    });
  }

  private *pages(seen: SkySeen, plans: readonly PagePlan[]): Generator<void, CloudPageInput[]> {
    const { core } = this, laid = plans.map(plan => ({ ...plan, c: this.along(seen, plan.aheadKm) }));
    for (const { c, halfKm, size } of laid) { madeRecord(core.lay(...c, halfKm, size), 'a page of clouds'); yield; }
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

  *make(seen: LitSky, plan: SkyPlan): Generator<void, CloudSkyInput> {
    const { core } = this;
    this.open(seen, plan);
    madeRecord(core.bare(), 'a bare sky');
    madeRecord(core.vox_clear(), 'a bare sky');
    yield;
    let grown = 0;
    const storms = plan.storms ? this.stormsAbout(seen, plan.storms.reachKm) : [];
    if (plan.heaps) grown += Number(this.grown(seen.up, plan.heaps, 0.9 * plan.heaps.halfKm, 0, false) >= 0);
    yield;
    for (const [i, box] of (plan.storms ? boxesOf(plan.storms, storms) : []).entries()) { grown += Number(this.grown(storms[i]!.at, box, 0, box.halfKm - EDGE_KM, true) >= 0); yield; }
    const vox = this.voxels(grown);
    const sheets = yield* this.pages(seen, plan.pages);
    const lit = dot(seen.up, seen.sun) > -0.1;
    const vols: CloudVolInput[] = [];
    if (lit) for (const depth of plan.depths) { vols.push(this.depth(seen, depth)); yield; }
    madeRecord(core.flow(...broadly(seen.up)), 'the drift of clouds');
    const flowKmH = vectorAt(words(core), 0);
    return { radiusKm: this.radiusKm, topKm: TOP_KM, hours: this.world.hours, eyeDir: seen.up, flowKmH,
      starDir: seen.sun, quality: 1, lean: true, drawClouds: true, shafts: true, sheets, isHalved: true, billowSide: BILLOW_SIDE, billows: this.layer.billows.slice(), vox, vols };
  }
}
