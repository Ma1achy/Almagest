/**
 * Stars like the Sun, drawn as cloud/stars-look-3 drew its Sun: star-sun.wgsl with the rows of sun-rows.ts and the light of star-light.ts. The widest one in the picture; until its light has come, and for
 * all others, the plainer surface of star.ts stands. All its light together stays that of its even disc, so a star does not jump as its surface shows. Flares burn on it by star.ts's record and clock, over the spots this surface shows; the study's Sun had none.
 */
import { Table } from '../../engine/table';
import type { Jobs } from '../../engine/jobs';
import noiseWgsl from '../../shaders/photometric/body/star-noise.wgsl?raw';
import hydrogenWgsl from '../../shaders/photometric/body/star-hydrogen.wgsl?raw';
import surfaceWgsl from '../../shaders/photometric/body/star-sun.wgsl?raw';
import sunWgsl from '../../shaders/photometric/body/sun.wgsl?raw';
import { seconds, steps, window, type Moment } from '../../universe/clock';
import { Chance } from '../../universe/systems/chance';
import { DAY, SUN_K, SUN_M } from '../../universe/systems/record';
import { onLine, type Bands, type BodyFrame } from './frame';
import type { V3 } from './light';
import type { PartLayer, TracePart } from './parts';
import type { BodyScene, Sphere } from './scene';
import { ANGLES, lightTable, readLight, starLight, SURFACES, surfacesOf, type SurfaceAsk, type SurfaceLight } from './star-light';
import { FlareRows, FLARES, flaresAt, leaves, spotsSeen, type Flare, type Spot } from './star';
import { starPairs, type Draw } from './sun-groups';
import { LAYER_TEXELS, type TableRoom } from './tables';
import KEPT_FIELD from '../../star-life/kept-star.json';
import { SOURCE, sunAt, sunLaws, type SunNow, type SunStar } from './sun-rows';

export const SUN_POLES = 1536, PROMS = 14;
/** The red hydrogen line, um, and its width in ln(wavelength): the study's picture is the middle .05 nm of it. */
export const H_ALPHA = .65628, LINE_WIDTH = 1.5e-4;
/** Share of a channel that shows the line: all of it through a filter as narrow as the line, less through a wider one in proportion, as the surface beside the line comes in; none past 50 times its width or where the line is not in it [A]. */
export const lineShare = (bands: Bands, c: number) => onLine(bands, c, H_ALPHA, 50 * LINE_WIDTH) ? Math.min(1, LINE_WIDTH / Math.max(bands.widths![c]!, 1e-9)) : 0;
const each = (f: (c: number) => number): V3 => [f(0), f(1), f(2)], xyz = (v: V3) => ({ x: v[0], y: v[1], z: v[2] });
/** Height of granules over the lanes, Mm: the study's. */
const RELIEF = .35;
/** The rows body/sun.wgsl reads, in one layer of the shared tables: the trace has no uniform or storage buffer left when every part is on. */
export const SunRows = new Table('SUN', {
  x: ['x', 'y', 'z', 'ball'], y: ['x', 'y', 'z', 'from'], z: ['x', 'y', 'z', 'step'], m: ['x', 'y', 'z', 'rss'], size: ['mm', 'gran', 'rms', 'life'], heat: ['super', 't0', 'tu', 'tp'], peak: ['b', 'net', 't', 'seed'],
  count: ['poles', 'pad0', 'pad1', 'pad2'], relief: ['high', 'grown', 'pad1', 'pad2'], light: SURFACES * ANGLES, pole: SUN_POLES, flare: FlareRows.rows * FLARES, hot: ['r', 'g', 'b', 'flares'], line: ['fib', 'spic', 'proms', 'curves'], share: ['r', 'g', 'b', 'any'], middle: ['r', 'g', 'b', 'pad4'], prom: 3 * PROMS,
} as const);
/** The star's record for the study's laws. */
export function sunStar(s: Sphere): SunStar {
  return { seed: s.star!.seed, teff: s.temperatureK, logg: Math.log10(100 * s.star!.gravity), radius: s.radiusM / SUN_M, lum: (s.radiusM / SUN_M) ** 2 * (s.temperatureK / SUN_K) ** 4, period: s.star!.day / DAY };
}
/** Dwarfs whose outer layer boils, down to where the study's red dwarf has rules of its own [A: 3700 K]. */
export const sunLike = (s: Sphere) => !!s.star && s.temperatureK > 3700 && s.star.gravity > 30 && sunLaws(sunStar(s)).convective > .5;
/** Hours for the patterns: over after 65536 turns of the granules' clock, 1.7 years on the Sun, or a float could not tell the minutes. */
const hours = (t: Moment, life: number) => window(t, steps(2 * life * 3600 * 65536)).share * 2 * life * 65536;
/** Groups are laid out anew each quarter of an hour of the clock. */
const LAID = steps(900);
/** The clock of its groups: a kept star's stands `cycle` of its cycle and three days in at its record's moment, as the study's pictures do (scenes.py, `sun`). */
const groupsAt = (s: Sphere, t: Moment): Moment => s.star!.cycle === undefined ? t : t - (s.star!.since ?? 0n) + steps((s.star!.cycle * sunLaws(sunStar(s)).cycle + 3) * DAY);
export function sunNow(s: Sphere, at: Moment): SunNow {
  const t = groupsAt(s, at);
  const star = sunStar(s), now = sunAt(star, seconds(window(t, LAID).number * LAID) / DAY, uid => { const c = new Chance(star.seed >>> 0, Math.imul(uid + 1, 0x85ebca6b) >>> 0); let k = 0; return { u: () => c.u(1, k++), n: () => c.n(2, k++) } satisfies Draw; });
  if (s.star!.kept) { now.poles = KEPT_FIELD.poles.map(p => ({ at: [p[0]!, p[1]!, p[2]!] as V3, q: p[3]! })); now.m = [...KEPT_FIELD.m] as V3; }
  // Should there be too many, the weakest go.
  if (now.poles.length > SUN_POLES) now.poles = [...now.poles].sort((a, b) => Math.abs(b.q) - Math.abs(a.q)).slice(0, SUN_POLES);
  return now;
}
/** The table over the mean of the even disc: 2 int I mu dmu at the star's own temperature is 1 in every channel. */
export function overDisc(all: readonly SurfaceLight[], asks: readonly SurfaceAsk[], kelvin: number, bands: Bands): Float32Array {
  const t = lightTable(all, bands), n = 400;
  for (let c = 0; c < 3; c++) { let mean = 0; for (let i = 0; i < n; i++) { const mu = (i + .5) / n; mean += 2 * mu / n * Math.exp(readLight(t, asks, kelvin, mu, c)); } const l = Math.log(mean); for (let i = c; i < t.length; i += 4) t[i]! -= l; }
  return t;
}
/** The groups of spots as flares take them, widest first: the middle of a pair, and the radius of one of its two spots. In a quiet time with none, those star.ts would have, so that no flare is lost. */
export function sunSpots(s: Sphere, at: Moment): Spot[] {
  const t = groupsAt(s, at);
  const star = sunStar(s), pairs = starPairs(star.seed, seconds(window(t, LAID).number * LAID) / DAY, sunLaws(star)), out = pairs.map(p => { const m = p.plus.map((x, i) => x + p.minus[i]!) as V3, l = Math.hypot(...m); return { at: m.map(x => x / l) as V3, radius: Math.sqrt(2 * p.area) }; }).sort((a, b) => b.radius - a.radius);
  return out.length ? out : spotsSeen(s.star!, s.temperatureK, at).spots;
}
export interface Prominence { mid: V3; ax: V3; long: number; high: number; wide: number; tilt: number; seed: number }
/** Filaments and prominences (scenes.py, `proms`): mostly at middle latitudes, leaning as the old fields do. They stand for about a month of 27 days, then others; the chance is ours. */
export function prominences(s: Sphere, t: Moment): Prominence[] {
  const w = window(t, steps(27 * DAY)), c = new Chance(s.star!.seed >>> 0, Number(BigInt.asUintN(32, w.number)) ^ 0x7072_6f6d); let k = 0; const even = (a: number, b: number) => a + (b - a) * c.u(1, k++), n = () => c.n(2, k++);
  return Array.from({ length: PROMS }, () => {
    const lat = (c.u(1, k++) < .5 ? -1 : 1) * even(18, 62) * Math.PI / 180, lon = even(0, 2 * Math.PI), mid: V3 = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)], e: V3 = [-Math.sin(lon), Math.cos(lon), 0], up: V3 = [mid[1] * e[2] - mid[2] * e[1], mid[2] * e[0] - mid[0] * e[2], mid[0] * e[1] - mid[1] * e[0]], a = .35 * n() - Math.sign(lat) * .3;
    return { mid, ax: e.map((x, i) => x * Math.cos(a) + up[i]! * Math.sin(a)) as V3, long: even(.12, .5), high: even(.045, .11), wide: even(.006, .011), seed: 1 + Math.floor(9998 * c.u(1, k++)), tilt: .25 * n() };
  });
}
export const sunFlares = (s: Sphere, t: Moment): Flare[] => flaresAt(s.star!, s.temperatureK, sunSpots(s, t), t);
export function sunRows(s: Sphere, now: SunNow, t: Moment, row: number, view: (v: readonly number[]) => V3, asks: readonly SurfaceAsk[], light: Float32Array, bands: Bands, combed = false, grown = 0): Float32Array {
  const out = new Float32Array(LAYER_TEXELS * 4), w = now.laws, a = s.star!.axes, axis = (i: number) => { const v = view(a.slice(3 * i, 3 * i + 3)); return { x: v[0], y: v[1], z: v[2] }; }, from = 1 / asks[0]!.teff;
  SunRows.writeSome({ x: { ...axis(0), ball: row }, y: { ...axis(1), from }, z: { ...axis(2), step: (1 / asks[asks.length - 1]!.teff - from) / (asks.length - 1) }, m: { x: now.m[0], y: now.m[1], z: now.m[2], rss: SOURCE },
    size: { mm: w.mm, gran: w.gran, rms: w.granRms, life: w.granLife }, heat: { super: w.super, t0: now.t0, tu: w.tu, tp: w.tp }, peak: { b: w.bpeak, net: w.qnet, t: hours(t, w.granLife), seed: (s.star!.seed >>> 0) % 4096 },
    count: { poles: now.poles.length, pad0: 0, pad1: 0, pad2: 0 }, relief: { high: RELIEF / w.mm, grown, pad1: 0, pad2: 0 }, light }, out);
  now.poles.forEach((p, i) => out.set([...p.at, p.q], SunRows.float('pole') + 4 * i));
  const flares = sunFlares(s, t), sent = (K: number, c: number) => bands.channels[c]!.reduce((n, [um, k]) => n + k * leaves(K, um, bands.z), 0), warm = each(c => sent(9500, c) / Math.max(sent(s.temperatureK, c), 1e-300));
  flares.forEach((f, i) => FlareRows.writeSome({ at: { ...xyz(f.at), size: f.size }, along: { ...xyz(f.along), share: f.share } }, out, SunRows.at.flare + FlareRows.rows * i)); SunRows.writeSome({ hot: { r: warm[0], g: warm[1], b: warm[2], flares: flares.length } }, out);
  const share = each(c => lineShare(bands, c)), any = Math.max(...share);
  if (any > 0) {
    // The picture's unit is the light of the disc's middle beside the line, over the mean of the even disc.
    const spic = Math.min(Math.max(10 ** (4.44 - Math.log10(100 * s.star!.gravity)) * s.temperatureK / 5772, .05), 50), all = prominences(s, t);
    SunRows.writeSome({ line: { fib: .18 / w.mm, spic, proms: all.length, curves: Number(combed) }, share: { r: share[0], g: share[1], b: share[2], any }, middle: { r: Math.exp(readLight(light, asks, s.temperatureK, 1, 0)), g: Math.exp(readLight(light, asks, s.temperatureK, 1, 1)), b: Math.exp(readLight(light, asks, s.temperatureK, 1, 2)), pad4: 0 } }, out);
    all.forEach((p, i) => out.set([...p.mid, p.long, ...p.ax, p.high, p.wide, p.tilt, p.seed, 0], SunRows.float('prom') + 12 * i));
  }
  return out;
}
const own = (text: string) => text.replace(/\bsun_poles\[(\w+)\]/g, 'sun_row(SUN_FIRST + $1)');
export const sunPart: TracePart = { id: 'sun', shares: [noiseWgsl], module: `${own(surfaceWgsl)}\n${hydrogenWgsl.replace(/\bsun_proms\[i\]/g, 'sun_prom(i)')}\n${sunWgsl}`, tables: 1, at: { surface: 'if (b.star > 0.5 && sun_here(b) && sun_row(SUN_LINE + 1u).w > 0.0) { let g = sun_in_line(b, d, m, sin_t, cos_t, pixel); light += through * g.xyz; if (g.w > 0.5) { if (dist == 0.0) { dist = b.dist - b.radius; } through = vec3f(0.0); } continue; }', leaving: 'if (b.star > 0.5 && sun_here(b)) { return sun_light(b, normal, mu); }' } };
export class SunLayer implements PartLayer {
  readonly part = sunPart; waits = false; /** Jets and fibrils are drawn as threads over this (corona.ts). */ combed = false; /** First layer of the dark growth's tables (mat.ts); 0: none. */ grown = 0; /** Given by the pass before each picture. */ jobs: (() => Jobs) | null = null;
  private readonly none = new Float32Array(LAYER_TEXELS * 4).fill(-1, 3, 4); private readonly made = new Map<string, SurfaceLight>(); private stop?: () => void;
  private laid?: { key: string; now: SunNow }; private table?: { key: string; light: Float32Array };
  constructor(private readonly ready: () => void) {}
  static wanted(scene: BodyScene) { return scene.spheres.some(sunLike); }
  wanted(scene: BodyScene) { return SunLayer.wanted(scene); }
  entries(): GPUBindGroupEntry[] { return []; }
  /** The fourteen surfaces, when all are there; asks for what is not. */
  private surfaces(asks: readonly SurfaceAsk[]): SurfaceLight[] | null {
    const jobs = this.jobs?.(); if (!jobs) return null;
    this.stop ??= jobs.onDone(this.ready);
    for (const d of jobs.take<SurfaceLight>(starLight, 1e7)) this.made.set(d.key, d.made);
    const keys = asks.map(a => { const k = `${starLight.id}|surface|${JSON.stringify(a)}`; return this.made.has(k) ? k : jobs.ask(starLight, 'surface', a, 40); }), all = keys.map(k => this.made.get(k));
    jobs.begin(starLight); this.waits = all.some((l, i) => !l && !jobs.hopeless(keys[i]!));
    return all.every(l => l) ? all as SurfaceLight[] : null;
  }
  write(f: BodyFrame, bands: Bands, scene: BodyScene, _from?: unknown, _air?: unknown, room?: TableRoom): void {
    if (!room) throw new Error('The Sun needs its place among the tables');
    const wide = f.order.map((s, row) => ({ s, row, a: s.radiusM / Math.hypot(...f.eyeKm[row]!) })).filter(x => sunLike(x.s)).sort((x, y) => y.a - x.a || (x.s.id < y.s.id ? -1 : 1))[0]; this.waits = false;
    if (!wide) { room.put(0, this.none); return; }
    const { s, row } = wide, star = sunStar(s), asks = surfacesOf(sunLaws(star), star.logg), all = this.surfaces(asks);
    if (!all) { room.put(0, this.none); return; }
    const key = JSON.stringify([star, bands]), when = JSON.stringify([star, String(window(scene.time, LAID).number)]);
    if (this.table?.key !== key) this.table = { key, light: overDisc(all, asks, star.teff, bands) };
    if (this.laid?.key !== when) this.laid = { key: when, now: sunNow(s, scene.time) };
    room.put(0, sunRows(s, this.laid.now, scene.time, row, f.view, asks, this.table.light, bands, this.combed, this.grown) as Float32Array<ArrayBuffer>);
  }
  destroy(): void { this.stop?.(); }
}
