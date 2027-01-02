import latticeWgsl from '../../../../core/random/lattice.wgsl?raw';
import { parsecM } from '../../../../core/physics/constants';
import { broken } from '../../../../core/result';
// source: cloud/stars-look-3
import { Table } from '../../../../core/memory/table';
import gasWgsl from './star.wgsl?raw';
import cellsWgsl from '../cells.wgsl?raw';
import noiseWgsl from '../../../../engine/render/shaders/star-noise.wgsl?raw';
import { seconds, type Moment } from '../../../../universe/time/clock';
import { flattened, turning } from '../../../../universe/systems/air/gassy';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import type { BodyFrame } from '../../../../engine/simulate/worlds/frame';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { HELIUM_II, HYDROGEN, lineShare, NEBULA_RED, OXYGEN, type Lines } from '../../../../core/physics/light/emission/lines';
import { glowRows } from '../neutron/index';
import type { PartLayer, TracePart } from '../../../../engine/render/worlds/trace-part.gpu';
import { radiance } from '../../../../core/physics/light/planck';
import type { BodyScene, Sphere } from '../../../../engine/simulate/worlds/scene';
import { LAYER_TEXELS, type TableRoom } from '../../../../engine/render/worlds/layers';
import { unitS, hueOf, bandExtinction, bandDustAlbedo, bandAmbientStarlight, bandLimbBase, WOLF, RUBBLE_GAS, gasReach } from './light';
const KINDS = { wind: 0, 'wolf-rayet': 0, fast: 0, dust: 1, brown: 2, rubble: 3, nebula: 4 } as const, PC = parsecM;
export const GasRows = new Table('GAS', { x: ['x', 'y', 'z', 'ball'], y: ['x', 'y', 'z', 't'], z: ['x', 'y', 'z'], own: ['kind', 'kelvin', 'seed', 'reach'], a: ['x', 'y', 'z', 'w'], b: ['x', 'y', 'z', 'w'], c: ['x', 'y', 'z', 'w'], d: ['x', 'y', 'z', 'w'], red: ['r', 'g', 'b'], blue: ['r', 'g', 'b'], hue: ['r', 'g', 'b'], ext: ['r', 'g', 'b'], sky: ['r', 'g', 'b'], limb: ['r', 'g', 'b'] } as const);
export function gasRows(s: Sphere, row: number, view: (v: readonly number[]) => Vector3, bands: Bands, now: Moment, logShift = 0): Float32Array<ArrayBuffer> {
  const invShift = logShift > 0 ? Math.exp(-logShift) : 1;
  const g = s.gassy!, k = g.gas, out = new Float32Array(4 * LAYER_TEXELS), ax = (i: number) => { const v = view(g.axes.slice(3 * i, 3 * i + 3)); return { x: v[0], y: v[1], z: v[2] }; }, lines = (l: Lines, by: number) => { const v = lineShare(bands, l); return { r: v[0] * by, g: v[1] * by, b: v[2] * by }; }, four = (x = 0, y = 0, z = 0, w = 0) => ({ x, y, z, w });
  const flat = k.kind === 'wind' || k.kind === 'fast' ? flattened(turning({ mass: g.mass, radius: s.radiusM, day: g.day })) : null, t = (g.t + seconds(now - g.since) / unitS(s, g)) % 65536, hue = hueOf(k, s.temperatureK, bands), wind = Math.max(k.kind === 'wind' ? k.depth / .035 : 1, 0);
  const ext = bandExtinction(bands, 1.5), sky = k.kind === 'rubble' ? bandDustAlbedo(bands, 0.47, 0.55) : bandAmbientStarlight(bands, 5800, 0.4), limb = bandLimbBase(bands);
  const said = k.kind === 'wind' ? { a: four(k.depth, .01 * wind * wind, .02, k.clump), b: four(k.streams, .32 * g.t, .32, .8), c: four(0, 0, flat!.o2, flat!.equator), d: four(flat!.level, flat!.pull), red: lines(HYDROGEN, .1), blue: lines(HELIUM_II, .05) }
    : k.kind === 'wolf-rayet' ? { a: four(k.depth, .3, .5, k.clump), b: four(k.streams, .22 * g.t, .22, 1), c: four(1, 0, 0, 1), d: four(1, 1), red: lines(NEBULA_RED, .34), blue: lines(WOLF, .22) }
    : k.kind === 'fast' ? { a: four(0, 1), b: four(0, 0, .32, .8), c: four(0, k.disc, flat!.o2, flat!.equator), d: four(flat!.level, flat!.pull), red: lines(HYDROGEN, k.disc > 5 ? .26 : 1.1) }
    : k.kind === 'dust' ? { a: four(k.from, k.depth, k.gap, k.bipolar) } : k.kind === 'brown' ? { a: four(k.deep, k.top, k.bands, .6 * k.aurora), b: four(k.lean, k.leanAt, k.oval), red: lines(HYDROGEN, 1) }
    : k.kind === 'rubble' ? { a: four(k.inner, k.outer, k.depth, RUBBLE_GAS), red: lines([[.65628, 1], [.8542, 2.5], [.8662, 2.25], [.8498, 2]], 1 / .636) }
    // source: ESTIMATE, line emission share of starlight
    : { a: four(k.parsecs * PC / s.radiusM, k.depth, .25 * invShift * Math.max(...[0, 1, 2].map(c => bands.channels[c]!.reduce((q, [um, w]) => q + w * radiance(s.temperatureK, um, bands.z), 0))) * Math.PI * (s.radiusM / (k.parsecs * PC)) ** 2, .01 * (s.radiusM / (k.parsecs * PC)) ** 2 * 50), red: lines(NEBULA_RED, 1), blue: lines(OXYGEN, 1) };
  GasRows.writeSome({ x: { ...ax(0), ball: row }, y: { ...ax(1), t }, z: ax(2), own: { kind: KINDS[k.kind], kelvin: s.temperatureK, seed: g.seed % 65536, reach: gasReach(s, k) }, hue: { r: hue[0], g: hue[1], b: hue[2] }, ext: { r: ext[0], g: ext[1], b: ext[2] }, sky: { r: sky[0], g: sky[1], b: sky[2] }, limb: { r: limb[0], g: limb[1], b: limb[2] }, ...said }, out);
  return out;
}
export const gasPart: TracePart = { id: 'gassy', shares: [latticeWgsl, noiseWgsl, cellsWgsl], module: gasWgsl, tables: 2, at: { ball: `if (b.star > 0.5 && gs_here(b)) {
  let seen = gs_look(b, p, d, ahead, id.xy);
  light += through * seen.light;
  if (dist == 0.0 && (seen.hit > 0.5 || seen.through.y < 0.98)) { dist = b.dist; }
  through *= seen.through;
  continue;
}` } };
export class GasStarLayer implements PartLayer {
  readonly part = gasPart; private readonly none = new Float32Array(4 * LAYER_TEXELS).fill(-1, 3, 4); private bandsOf = '';
  static wanted(scene: BodyScene) { return scene.spheres.some(s => s.gassy); }
  wanted(scene: BodyScene) { return GasStarLayer.wanted(scene); }
  entries(): GPUBindGroupEntry[] { return []; }
  write(f: BodyFrame, bands: Bands, scene: BodyScene, _from?: unknown, _air?: unknown, room?: TableRoom): void {
    if (!room) broken('A star of gas needs its place among the tables');
    const wide = f.order.map((s, row) => ({ s, row, a: s.gassy ? s.radiusM * gasReach(s, s.gassy.gas) / Math.hypot(...f.eyeKm[row]!) : -1 })).filter(x => x.a > 0).sort((x, y) => y.a - x.a || (x.s.id < y.s.id ? -1 : 1))[0], key = JSON.stringify(bands);
    if (!wide) { room.put(0, this.none); return; }
    if (room.fresh || key !== this.bandsOf) { this.bandsOf = key; room.put(1, glowRows(bands)); }
    room.put(0, gasRows(wide.s, wide.row, f.view, bands, scene.time));
  }
  destroy(): void {}
}
