import latticeWgsl from '../../../../core/random/lattice.wgsl?raw';
import { gravityM3KgS2, lightSpeedMS } from '../../../../core/physics/constants';
import { broken } from '../../../../core/result';
// source: cloud/compact-look-4 compact-look/star3.cpp
import { Table } from '../../../../core/memory/table';
import rayStepWgsl from '../../../../core/math/integration/ray-step.wgsl?raw';
import noiseWgsl from '../../../../engine/render/shaders/star-noise.wgsl?raw';
import windWgsl from './pulsar-wind.wgsl?raw';
import neutronWgsl from './index.wgsl?raw';
import { bellDraw, draw } from '../../../../core/random/chain';
import { seconds, type Moment } from '../../../../universe/time/clock';
import { phase, rate, turns } from '../../../../universe/time/clock';
import { flareAt, spinPower, plasmaAt, slipAt, slipHeat, type Compact, type CompactLook, type Plasma } from '../../../../universe/systems/stars/compact';
import type { Jobs } from '../../../../engine/run/jobs/queue';
import { CRUST, crustJobs, type CrustAsk, type CrustMade } from './crust';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import type { BodyFrame } from '../../../../engine/simulate/worlds/frame';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { PartLayer, TracePart } from '../../../../engine/render/worlds/trace-part.gpu';
import { radiance } from '../../../../core/physics/light/planck';
import type { BodyScene, Sphere } from '../../../../engine/simulate/worlds/scene';
import { starNoise } from '../noise';
import { LAYER_TEXELS, layers, type TableRoom } from '../../../../engine/render/worlds/layers';

export const CAPS = 8, SKIN = 140, LIGHT = LAYER_TEXELS, LIGHT_FROM = 500, LIGHT_SPAN = 2e7;
export const NeutronRows = new Table('NEUTRON', {
  x: ['x', 'y', 'z', 'ball'], y: ['x', 'y', 'z', 'm'], z: ['x', 'y', 'z', 'turn'], axis: ['x', 'y', 'z', 'pole4'], heat: ['belt4', 'smear', 'caps', 'grid'], edge: ['r', 'g', 'b', 'fire'], plasma: ['size', 'span', 'core', 'load'],
  skin: ['soft', 'halo', 'wide', 'thread'], ring: ['r', 'g', 'b', 'back'], reach: ['reach', 'field', 'twist', 'step'], energy: ['r', 'g', 'b', 'drift'], count: ['points', 'rays', 'crust', 'pad1'], cap: 3 * CAPS, point: SKIN, wind: ['x', 'y', 'z', 'light'], lean: ['sin', 'cos', 'at', 'ball'], turns: ['t'],
} as const);
// source: cloud/compact-look-4 (H atmosphere limb-darkening fit)
const EDGE = [.35, .55, .8] as const;
const G_C2 = gravityM3KgS2 / lightSpeedMS ** 2;
export const compactness = (s: Sphere) => G_C2 * s.compact!.mass / s.radiusM;
const on = (colat: number, lon: number): Vector3 => [Math.sin(colat) * Math.cos(lon), Math.sin(colat) * Math.sin(lon), Math.cos(colat)];
export const keV = (bands: Bands, c: number) => { let a = 0, b = 0; for (const [um, w] of bands.channels[c]!) { a += w * 1.239842e-3 / um; b += w; } return a / Math.max(b, 1e-30) * (1 + bands.z); };
export function glowLogShift(bands: Bands): number {
  let maxLn = -Infinity;
  for (let c = 0; c < 3; c++) {
    const peak = bands.channels[c]!.reduce((a, [um, w]) => a + w * radiance(LIGHT_FROM * LIGHT_SPAN, um, bands.z), 0);
    maxLn = Math.max(maxLn, Math.log(Math.max(peak, 1e-37)));
  }
  return maxLn > 75 ? Math.ceil(maxLn - 65) : 0;
}
export function glowRows(bands: Bands, logShift = 0): Float32Array<ArrayBuffer> {
  const out = new Float32Array(4 * LIGHT);
  const cap = logShift > 0 ? 80 : 87;
  for (let i = 0; i < LIGHT; i++) {
    const T = LIGHT_FROM * LIGHT_SPAN ** (i / (LIGHT - 1));
    for (let c = 0; c < 3; c++) {
      const raw = Math.log(Math.max(bands.channels[c]!.reduce((a, [um, w]) => a + w * radiance(T, um, bands.z), 0), 1e-37));
      out[4 * i + c] = Math.min(cap, Math.max(-85, raw - logShift));
    }
  }
  return out;
}
export const plasmaOf = (c: CompactLook, t: Moment): Plasma | null => (c.star.plasma ? plasmaAt(c.star.plasma, c.star.plasma.age + seconds(t - c.since)) : null) ?? flareAt(c.star, c.seed, t);
export function patchSize(p: Plasma, ph: number): number {
  const q = (ph / p.span) ** 2, n = starNoise(ph * 1.9, 3.3, 7, 921) * .3 + starNoise(ph * 4.6, 1.3, 9, 922) * .2 + starNoise(ph * 11, 5.3, 2, 923) * .09;
  return 1 + (p.size - 1) * Math.exp(-.5 * q - .25 * q * q) * Math.exp(1.1 * n);
}
export function skinOf(c: Compact, p: Plasma, seed: number): Vector3[] {
  const m = on(c.lean, c.leanAt), e: Vector3 = [Math.cos(c.lean) * Math.cos(c.leanAt), Math.cos(c.lean) * Math.sin(c.leanAt), -Math.sin(c.lean)], f: Vector3 = [m[1] * e[2] - m[2] * e[1], m[2] * e[0] - m[0] * e[2], m[0] * e[1] - m[1] * e[0]], out: Vector3[] = [];
  for (let k = 0; out.length < SKIN && k < 40 * SKIN; k++) {
    const ph = p.span * bellDraw(seed, 'compact.skin', k), L = 1 + (patchSize(p, ph) - 1) * .85, mu = 2 * draw(seed, 'compact.skin-at', k) - 1, r = L * (1 - mu * mu), s = Math.sqrt(1 - mu * mu);
    if (r > 1.02 && L > 1.15) out.push(m.map((x, i) => r * (mu * x + s * (Math.cos(ph) * e[i]! + Math.sin(ph) * f[i]!))) as Vector3);
  }
  return out;
}
export function neutronRows(s: Sphere, row: number, view: (v: readonly number[]) => Vector3, bands: Bands, t: Moment, smear = 0, crust = false, eye?: readonly number[], least = .002, logShift = 0): Float32Array<ArrayBuffer> {
  const out = new Float32Array(4 * LAYER_TEXELS), c = s.compact!, star = c.star, m = compactness(s), axis = (i: number) => { const v = view(c.axes.slice(3 * i, 3 * i + 3)); return { x: v[0], y: v[1], z: v[2] }; }, a = on(star.lean, star.leanAt), fire = plasmaOf(c, t);
  const E = [0, 1, 2].map(i => keV(bands, i)), rank = E.map(x => E.filter(y => y < x).length), G = star.field / 1e12, skin = fire ? skinOf(star, fire, c.seed) : [];
  // source: ESTIMATE, cyclotron resonance (11.6 keV at 1e12 G, 0.73x)
  const ring = E.map(x => Math.min(40, .73 * Math.cbrt(5.8 * G / Math.max(x, 1e-6))));
  NeutronRows.writeSome({
    x: { ...axis(0), ball: row }, y: { ...axis(1), m }, z: { ...axis(2), turn: Math.min(.9, 2 * Math.PI * s.radiusM / (c.day * lightSpeedMS) / Math.sqrt(1 - 2 * m)) }, axis: { x: a[0], y: a[1], z: a[2], pole4: star.pole ** 4 },
    heat: { belt4: star.belt ** 4, smear, caps: Math.min(CAPS, star.caps.length), grid: 0 }, edge: { r: EDGE[rank[0]!]!, g: EDGE[rank[1]!]!, b: EDGE[rank[2]!]!, fire: Number(!!fire) },
    ...fire ? { plasma: { size: fire.size, span: fire.span, core: fire.core, load: fire.load }, skin: { soft: fire.soft, halo: fire.halo, wide: fire.wide, thread: fire.thread }, reach: { reach: 1.15 * Math.max(...ring) + 6, field: G, twist: fire.twist, step: 1 } } : {},
    ring: { r: ring[0]!, g: ring[1]!, b: ring[2]!, back: fire?.back ?? 0 }, energy: { r: E[0]!, g: E[1]!, b: E[2]!, drift: fire ? .15 * (fire.age - (star.plasma?.age ?? 8)) : 0 }, count: { points: skin.length, rays: 2, crust: Number(crust), pad1: 0 },
  }, out);
  // source: cloud/compact-look-4 wind.py (wind_unit)
  const cylinder = lightSpeedMS * c.day / (2 * Math.PI); if (eye && star.kind === 'neutron star' && star.field / c.day ** 2 > 1.7e11 && !fire && 6 * cylinder / Math.hypot(...eye) > least) {
    const own = (v: readonly number[]) => [0, 1, 2].map(i => { const a = view(c.axes.slice(3 * i, 3 * i + 3)); return a[0] * v[0]! + a[1] * v[1]! + a[2] * v[2]!; }), e = own(eye.map(x => -x / cylinder));
    NeutronRows.writeSome({ wind: { x: e[0]!, y: e[1]!, z: e[2]!, light: 1.3e-5 * spinPower(c.day, star.field) / 3.2e14 / (4 * Math.PI) / (1.6 * cylinder * cylinder) / 3.631e-32 / Math.exp(logShift) }, lean: { sin: Math.sin(star.lean), cos: Math.cos(star.lean), at: star.leanAt, ball: s.radiusM / cylinder }, turns: { t: 2 * Math.PI * (Number(BigInt.asUintN(5, turns(t, rate(c.day)))) + phase(t, rate(c.day))) } }, out);
  }
  star.caps.slice(0, CAPS).forEach((k, i) => out.set([...on(...k.at), k.radius, ...(k.cut ? [...on(...k.cut.at), k.cut.radius] : [0, 0, 0, 0]), k.kelvin ** 4, k.edge ?? .012, k.rim ?? .25, 0], NeutronRows.float('cap') + 12 * i));
  skin.forEach((p, i) => out.set(p, NeutronRows.float('point') + 4 * i));
  return out;
}
const CRUST_LAYERS = Math.ceil(CRUST.rows * CRUST.columns / 4 / LAYER_TEXELS);
export const crustAsk = (c: CompactLook, t: Moment): CrustAsk | null => c.star.buried ? { seed: c.seed, buried: c.star.buried, fault: Math.round(20 * (c.star.slipped === undefined ? slipAt(c.star, c.seed, c.day, t) : slipHeat(c.star.slipped + seconds(t - c.since) / 86400))) / 20, rows: CRUST.rows } : null;
export const neutronPart: TracePart = { id: 'neutron', shares: [latticeWgsl, noiseWgsl, rayStepWgsl], module: `${neutronWgsl}\n${windWgsl}`, tables: 2 + CRUST_LAYERS, at: {
  ball: `if (b.star > 0.5 && ns_here(b)) {
  let seen = ns_look(b, p, d, ahead, id.xy);
  light += through * seen.light;
  if (dist == 0.0 && seen.through < 0.98) { dist = select(b.dist, seen.dist, seen.dist > 0.0); }
  through *= seen.through;
  continue;
}`, end: 'light += through * pw_look(d, id.xy);' } };
export class NeutronLayer implements PartLayer {
  readonly part = neutronPart; waits = false;   jobs: (() => Jobs) | null = null; private stop?: () => void; private crust = '';
  constructor(private readonly ready: () => void) {}
  private readonly none = new Float32Array(4 * LAYER_TEXELS).fill(-1, 3, 4); private bandsOf = ''; private last: Moment | null = null;
  static wanted(scene: BodyScene) { return scene.spheres.some(s => s.compact?.star.kind === 'neutron star'); }
  wanted(scene: BodyScene) { return NeutronLayer.wanted(scene); }
  entries(): GPUBindGroupEntry[] { return []; }
  write(f: BodyFrame, bands: Bands, scene: BodyScene, from: { seconds?: number }, _air?: unknown, room?: TableRoom): void {
    if (!room) broken('A neutron star needs its place among the tables');
    const wide = f.order.map((s, row) => ({ s, row, a: s.radiusM / Math.hypot(...f.eyeKm[row]!) })).filter(x => x.s.compact?.star.kind === 'neutron star').sort((x, y) => y.a - x.a || (x.s.id < y.s.id ? -1 : 1))[0];
    const key = JSON.stringify(bands), gone = this.last === null || (from.seconds ?? Infinity) > 1 ? 0 : Math.abs(seconds(scene.time - this.last)); this.last = scene.time;
    if (!wide) { room.put(0, this.none); this.bandsOf = ''; return; }
    if (room.fresh || key !== this.bandsOf) { this.bandsOf = key; room.put(1, glowRows(bands)); }
    const ask = crustAsk(wide.s.compact!, scene.time), jobs = this.jobs?.(); this.waits = false; if (room.fresh) this.crust = '';
    if (ask && jobs) {
      const name = `${crustJobs.id}|heat|${JSON.stringify(ask)}`; this.stop ??= jobs.onDone(this.ready);
      for (const d of jobs.take<CrustMade>(crustJobs, 1e8)) if (d.key === name) { room.put(2, layers(d.made.heat, CRUST_LAYERS)); this.crust = name; }
      if (this.crust !== name) { jobs.ask(crustJobs, 'heat', ask, 55); this.waits = !jobs.hopeless(name); } jobs.begin(crustJobs);
      if (this.crust !== name && !this.crust.includes(JSON.stringify(ask.buried))) this.crust = '';
    }
    room.put(0, neutronRows(wide.s, wide.row, f.view, bands, scene.time, gone / wide.s.compact!.day, !!ask && this.crust !== '', f.eyeKm[wide.row]!.map(x => x * 1e3), 4 / f.focal));
  }
  destroy(): void { this.stop?.(); }
}
