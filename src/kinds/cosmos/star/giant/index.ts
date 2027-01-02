import latticeWgsl from '../../../../core/random/lattice.wgsl?raw';
import { broken } from '../../../../core/result';
// source: cloud/stars-look-3
import { Table } from '../../../../core/memory/table';
import rayStepWgsl from '../../../../core/math/integration/ray-step.wgsl?raw';
import giantWgsl from './index.wgsl?raw';
import rayWgsl from './ray.wgsl?raw';
import cellsWgsl from '../cells.wgsl?raw';
import noiseWgsl from '../../../../engine/render/shaders/star-noise.wgsl?raw';
import { steps, window } from '../../../../universe/time/clock';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import type { BodyFrame } from '../../../../engine/simulate/worlds/frame';
import type { PartLayer, TracePart } from '../../../../engine/render/worlds/trace-part.gpu';
import type { BodyScene, Sphere } from '../../../../engine/simulate/worlds/scene';
import { boilS, slack, heatsOf, HEATS } from '../flares';
import { bandCoolTio, bandDustAlbedo, bandExtinction } from '../gas/light';
import { LAYER_TEXELS, type TableRoom } from '../../../../engine/render/worlds/layers';

export const GIANT = { on: false };
// source: scenes.py (supergiant)
const STUDY = { high: .045, cell: .85, contrast: .62, lump: .016, env: 6.5, rin: 2.4, dust: .16, mol: .55 } as const;
export const GIVES = .83;
export const GiantRows = new Table('GIANT', { x: ['x', 'y', 'z', 'ball'], y: ['x', 'y', 'z', 'pad0'], z: ['x', 'y', 'z', 'pad1'], gas: ['kelvin', 'high', 'cell', 'contrast'], veil: ['lump', 'env', 'rin', 'dust'], time: ['life', 't', 'mol', 'seed'], own: ['share', 'pad2', 'pad3', 'pad4'], heat: HEATS, ext: ['r', 'g', 'b'], albedo: ['r', 'g', 'b'], cool: ['r', 'g', 'b'] } as const);
export const isGiant = (s: Sphere) => !!s.star && s.temperatureK < 5000 && slack(s.star.gravity) > .5;
const LIVES = 4096;
export function giantRows(s: Sphere, row: number, view: BodyFrame['view'], bands: Bands, scene: Pick<BodyScene, 'time'>): Float32Array {
  const out = new Float32Array(LAYER_TEXELS * 4), a = s.star!.axes, axis = (i: number) => { const v = view(a.slice(3 * i, 3 * i + 3)); return { x: v[0], y: v[1], z: v[2] }; };
  const ext = bandExtinction(bands, 1.15), albedo = bandDustAlbedo(bands, 0.55, 0.55), cool = bandCoolTio(bands);
  GiantRows.writeSome({ x: { ...axis(0), ball: row }, y: { ...axis(1), pad0: 0 }, z: { ...axis(2), pad1: 0 }, gas: { kelvin: s.temperatureK, high: STUDY.high, cell: STUDY.cell, contrast: STUDY.contrast }, veil: { lump: STUDY.lump, env: STUDY.env, rin: STUDY.rin, dust: STUDY.dust },
    time: { life: 1, t: window(scene.time, steps(LIVES * boilS(s.temperatureK, s.star!.gravity))).share * LIVES, mol: STUDY.mol, seed: (s.star!.seed >>> 0) % 4096 }, own: { share: 1 / GIVES, pad2: 0, pad3: 0, pad4: 0 }, heat: heatsOf(s.temperatureK, bands),
    ext: { r: ext[0], g: ext[1], b: ext[2] }, albedo: { r: albedo[0], g: albedo[1], b: albedo[2] }, cool: { r: cool[0], g: cool[1], b: cool[2] } }, out);
  return out;
}
export const giantPart: TracePart = { id: 'giant', shares: [latticeWgsl, noiseWgsl, cellsWgsl, rayStepWgsl], module: `${rayWgsl}\n${giantWgsl}`, tables: 1, at: {
  surface: 'if (b.star > 0.5 && r_px > GIANT_PX && giant_row(0u).w == f32(b.id)) { let g = giant_seen(b, d, m, sin_t, cos_t, pixel); light += through * g.light; if (dist == 0.0 && g.hit > 0.5) { dist = b.dist - b.radius; } through *= g.through; continue; }',
} };
export class GiantLayer implements PartLayer {
  readonly part = giantPart;
  static wanted(scene: BodyScene) { return scene.spheres.some(s => isGiant(s) && (GIANT.on || !!s.star!.deep)); }
  wanted(scene: BodyScene) { return GiantLayer.wanted(scene); }
  entries(): GPUBindGroupEntry[] { return []; }
  write(f: BodyFrame, bands: Bands, scene: BodyScene, _from?: unknown, _air?: unknown, room?: TableRoom): void {
    if (!room) broken('A supergiant needs its place among the tables');
    const wide = f.order.map((s, row) => ({ s, row, a: s.radiusM / Math.hypot(...f.eyeKm[row]!) })).filter(x => isGiant(x.s) && (GIANT.on || !!x.s.star!.deep)).sort((x, y) => y.a - x.a || (x.s.id < y.s.id ? -1 : 1))[0];
    room.put(0, (wide ? giantRows(wide.s, wide.row, f.view, bands, scene) : new Float32Array(LAYER_TEXELS * 4).fill(-1, 3, 4)) as Float32Array<ArrayBuffer>);
  }
  destroy(): void {}
}
