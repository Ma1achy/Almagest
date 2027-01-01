import { solarTemperatureK } from '../../../core/physics/constants';
import latticeWgsl from '../../../core/random/lattice.wgsl?raw';
import { broken } from '../../../core/result';
// source: cloud/stars-look-3
import { Table } from '../../../core/memory/table';
import type { Jobs } from '../../../engine/run/jobs/queue';
import noiseWgsl from '../../../engine/render/shaders/star-noise.wgsl?raw';
import hydrogenWgsl from './sun/hydrogen.wgsl?raw';
import surfaceWgsl from './sun/surface.wgsl?raw';
import sunWgsl from './sun/index.wgsl?raw';
import { steps, window, type Moment } from '../../../universe/time/clock';
import type { Bands } from '../../../core/physics/light/emission/bands';
import type { BodyFrame } from '../../../engine/simulate/worlds/frame';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import type { PartLayer, TracePart } from '../../../engine/render/worlds/trace-part.gpu';
import type { BodyScene, Sphere } from '../../../engine/simulate/worlds/scene';
import { ANGLES, atAngle, starLight, SURFACES, surfacesOf, type SurfaceAsk, type SurfaceLight, overDisc } from './sun/light';
import { FlareRows, FLARES, leaves } from './flares';
import { LAID, sunLike, sunStar, SUN_POLES, sunNow } from './sun/sunspots';
export { sunLike, sunSpots, sunStar } from './sun/sunspots';
import { LAYER_TEXELS, type TableRoom } from '../../../engine/render/worlds/layers';
import { SOURCE, sunLaws, type SunNow } from '../../../makers/cosmos/magnetism/star/sun-rows';
import { PROMS, prominences } from './corona/prominences';
import { sunFlares } from './corona/active-regions';
import { lineShare } from './sun/hydrogen';
import { HYDROGEN, lineShare as linesShare } from '../../../core/physics/light/emission/lines';
const each = (f: (c: number) => number): Vector3 => [f(0), f(1), f(2)], xyz = (v: Vector3) => ({ x: v[0], y: v[1], z: v[2] });
const RELIEF_MM = .35;
export const SunRows = new Table('SUN', {
  x: ['x', 'y', 'z', 'ball'], y: ['x', 'y', 'z', 'from'], z: ['x', 'y', 'z', 'step'], m: ['x', 'y', 'z', 'rss'], size: ['mm', 'gran', 'rms', 'life'], heat: ['super', 't0', 'tu', 'tp'], peak: ['b', 'net', 't', 'seed'],
  count: ['poles', 'layer', 'pad1', 'pad2'], relief: ['high', 'r', 'g', 'b'], light: SURFACES * ANGLES, pole: SUN_POLES, flare: FlareRows.rows * FLARES, hot: ['r', 'g', 'b', 'flares'], line: ['fib', 'spic', 'proms', 'curves'], share: ['r', 'g', 'b', 'any'], middle: ['r', 'g', 'b', 'pad4'], prom: 3 * PROMS,
} as const);
// source: cloud/stars-close stars-close/corona.py `spicules`, the scale height of the low atmosphere
const lowAirRadii = (s: Sphere) => 1.8e5 * (s.temperatureK / solarTemperatureK) * (274 / s.star!.gravity) / s.radiusM;
const hours = (t: Moment, life: number) => window(t, steps(2 * life * 3600 * 65536)).share * 2 * life * 65536;
export function sunRows(s: Sphere, now: SunNow, t: Moment, row: number, view: (v: readonly number[]) => Vector3, asks: readonly SurfaceAsk[], light: Float32Array, bands: Bands, combed = false): Float32Array {
  const out = new Float32Array(LAYER_TEXELS * 4), w = now.laws, a = s.star!.axes, axis = (i: number) => { const v = view(a.slice(3 * i, 3 * i + 3)); return { x: v[0], y: v[1], z: v[2] }; }, from = 1 / asks[0]!.teff, red = linesShare(bands, HYDROGEN), most = Math.max(...red, 1e-30);
  SunRows.writeSome({ x: { ...axis(0), ball: row }, y: { ...axis(1), from }, z: { ...axis(2), step: (1 / asks[asks.length - 1]!.teff - from) / (asks.length - 1) }, m: { x: now.m[0], y: now.m[1], z: now.m[2], rss: SOURCE },
    size: { mm: w.mm, gran: w.gran, rms: w.granRms, life: w.granLife }, heat: { super: w.super, t0: now.t0, tu: w.tu, tp: w.tp }, peak: { b: w.bpeak, net: w.qnet, t: hours(t, w.granLife), seed: (s.star!.seed >>> 0) % 4096 },
    count: { poles: now.poles.length, layer: lowAirRadii(s), pad1: 0, pad2: 0 }, relief: { high: RELIEF_MM / w.mm, r: red[0] / most, g: red[1] / most, b: red[2] / most }, light }, out);
  now.poles.forEach((p, i) => out.set([...p.at, p.q], SunRows.float('pole') + 4 * i));
  const flares = sunFlares(s, t), sent = (K: number, c: number) => bands.channels[c]!.reduce((n, [um, k]) => n + k * leaves(K, um, bands.z), 0), warm = each(c => sent(9500, c) / Math.max(sent(s.temperatureK, c), 1e-300));
  flares.forEach((f, i) => FlareRows.writeSome({ at: { ...xyz(f.at), size: f.size }, along: { ...xyz(f.along), share: f.share } }, out, SunRows.at.flare + FlareRows.rows * i)); SunRows.writeSome({ hot: { r: warm[0], g: warm[1], b: warm[2], flares: flares.length } }, out);
  const share = each(c => lineShare(bands, c)), any = Math.max(...share);
  if (any > 0) {
    const spic = Math.min(Math.max(10 ** (4.44 - Math.log10(100 * s.star!.gravity)) * s.temperatureK / 5772, .05), 50), all = prominences(s, t);
    SunRows.writeSome({ line: { fib: .18 / w.mm, spic, proms: all.length, curves: Number(combed) }, share: { r: share[0], g: share[1], b: share[2], any }, middle: { r: Math.exp(atAngle(light, asks, s.temperatureK, ANGLES - 1, 0)), g: Math.exp(atAngle(light, asks, s.temperatureK, ANGLES - 1, 1)), b: Math.exp(atAngle(light, asks, s.temperatureK, ANGLES - 1, 2)), pad4: 0 } }, out);
    all.forEach((p, i) => out.set([...p.mid, p.long, ...p.ax, p.high, p.wide, p.tilt, p.seed, 0], SunRows.float('prom') + 12 * i));
  }
  return out;
}
const own = (text: string) => text.replace(/\bsun_poles\[(\w+)\]/g, 'sun_row(SUN_FIRST + $1)');
export const sunPart: TracePart = { id: 'sun', shares: [latticeWgsl, noiseWgsl], module: `${own(surfaceWgsl)}\n${hydrogenWgsl.replace(/\bsun_proms\[i\]/g, 'sun_prom(i)')}\n${sunWgsl}`, tables: 1, at: { surface: 'if (b.star > 0.5 && sun_here(b) && sun_row(SUN_LINE + 1u).w > 0.0) { let g = sun_in_line(b, d, m, sin_t, cos_t, pixel); light += through * g.xyz; if (g.w > 0.5) { if (dist == 0.0) { dist = b.dist - b.radius; } through = vec3f(0.0); } continue; }', leaving: 'if (b.star > 0.5 && sun_here(b)) { return sun_light(b, normal, mu); }' } };
export class SunLayer implements PartLayer {
  count = 0;
  get holding() { return this.waits; }
  readonly part = sunPart; waits = false;   combed = false;   jobs: (() => Jobs) | null = null;
  private readonly none = new Float32Array(LAYER_TEXELS * 4).fill(-1, 3, 4); private readonly made = new Map<string, SurfaceLight>(); private stop?: () => void;
  private laid?: { key: string; now: SunNow }; private table?: { key: string; light: Float32Array };
  constructor(private readonly ready: () => void) {}
  static wanted(scene: BodyScene) { return scene.spheres.some(sunLike); }
  wanted(scene: BodyScene) { return SunLayer.wanted(scene); }
  entries(): GPUBindGroupEntry[] { return []; }
  private surfaces(asks: readonly SurfaceAsk[]): SurfaceLight[] | null {
    const jobs = this.jobs?.(); if (!jobs) return null;
    this.stop ??= jobs.onDone(this.ready);
    for (const d of jobs.take<SurfaceLight>(starLight, 1e7)) this.made.set(d.key, d.made);
    const keys = asks.map(a => { const k = `${starLight.id}|surface|${JSON.stringify(a)}`; return this.made.has(k) ? k : jobs.ask(starLight, 'surface', a, 40); }), all = keys.map(k => this.made.get(k));
    jobs.begin(starLight); this.waits = all.some((l, i) => !l && !jobs.hopeless(keys[i]!));
    return all.every(l => l) ? all as SurfaceLight[] : null;
  }
  write(f: BodyFrame, bands: Bands, scene: BodyScene, _from?: unknown, _air?: unknown, room?: TableRoom): void {
    if (!room) broken('The Sun needs its place among the tables');
    const wide = f.order.map((s, row) => ({ s, row, a: s.radiusM / Math.hypot(...f.eyeKm[row]!) })).filter(x => sunLike(x.s)).sort((x, y) => y.a - x.a || (x.s.id < y.s.id ? -1 : 1))[0]; this.waits = false;
    this.count = 0;
    if (!wide) { room.put(0, this.none); return; }
    const { s, row } = wide, star = sunStar(s), asks = surfacesOf(sunLaws(star), star.logg, 0, s.star!.elements), all = this.surfaces(asks);
    if (!all) { room.put(0, this.none); return; }
    const key = JSON.stringify([star, s.star!.elements, bands]), when = JSON.stringify([star, String(window(scene.time, LAID).number)]);
    if (this.table?.key !== key) this.table = { key, light: overDisc(all, asks, star.teff, bands) };
    if (this.laid?.key !== when) this.laid = { key: when, now: sunNow(s, scene.time) };
    this.count = 1;
    room.put(0, sunRows(s, this.laid.now, scene.time, row, f.view, asks, this.table.light, bands, this.combed) as Float32Array<ArrayBuffer>);
  }
  destroy(): void { this.stop?.(); }
}
