/**
 * What covers a star, from its record and the clock: granules, spots, bright faculae round them, flares. The makers are those of cloud/stars-look-3 (cells and granules,
 * the few huge cells of giants, spots from magnetic poles buried under the surface, the colour that molecules leave), taken over rule by rule.
 * A star is a function of its seed and the moment: groups live in windows of time, each cell has its own clock, nothing is remembered.
 * Shares of light are over the mean surface's, and the mean over the ball stays 1 but for flares, so a star keeps its light when its surface shows.
 * [M] measured, [A] assumed; sources in docs/ports/port-stars-holes.md.
 */
import { Table } from '../../engine/table';
import starWgsl from './shaders/star.wgsl?raw';
import { DAY, SUN_K, SUN_M } from '../../universe/systems/record';
import { Chance, clamp, smooth } from '../../universe/systems/chance';
import * as det from '../../universe/det';
import { seconds, steps, window, words, type Moment } from '../../universe/clock';
import type { Bands, BodyFrame } from '../../engine/body/frame';
import type { V3 } from '../../core/sunlight';
import { spotSet, type Draw, type SpotLaw } from './sun-groups';
import type { PartLayer, TracePart } from '../../engine/body/parts';
import { radiance } from '../../core/planck';
import type { Eruption } from './white-corona';
import { type BodyScene, type Sphere } from '../../engine/body/scene';

export interface StarLook {
  elements?: import('../../universe/elements').Inventory;
  seed: number;
  /** m s-2 at the surface. */
  gravity: number;
  /** Seconds a turn: fast ones are spotted. */
  day: number;
  /** Its axes now as rows on the system's: first meridian, middle, pole (as Sphere.spin.axes). */
  axes: number[];
  /** A disc in the telescope that covers the star: all dark up to the first radius, all clear from the second, radii of the star. */ mask?: [number, number];
  /** What it has thrown out, where a kept record says it; else by the clock (white-corona.ts). */ thrown?: Eruption;
  /** Hours since a flare over its widest group, and share of its cycle gone, when a kept record was made; and that moment. */ flare?: number; cycle?: number; since?: Moment; /** Drawn as a deep soft body of gas (giant.ts). */ deep?: true;
}
/** The study's red dwarf has 1415 (cloud/stars-look-3, spots.py). */
export const POLES = 1536, FLARES = 4, STARS = 2, HEATS = 32;
const SUN_G = 274, TAU = 2 * Math.PI;

/** 0 for all stars but supergiants, 1 for the slackest of them: from log g .6 to -.1 (cgs) their own churning holds the gas up and the cells grow huge, up to half the disc (seen on Antares and Betelgeuse [M]; the law between [A]). */
export const slack = (gravity: number) => 1 - smooth(-.1, .6, Math.log10(100 * gravity));
/** Size of a granule over the star's radius: 1.34 Mm on the Sun [M], growing with the height over which the gas thins, T / g [A: linear]. The coolest dwarfs have .004, as the study drew its red dwarf; the law alone gives .0013 there [A: chosen for the picture]. */
export const granule = (kelvin: number, gravity: number, radiusM: number) => Math.max(.004 * (1 - smooth(3300, 4300, kelvin)), Math.min(.85, 1.34e6 * (kelvin / SUN_K) * (SUN_G / gravity) / radiusM * (1 + 14 * slack(gravity))));
/** Spread of the light among granules: .15 on the Sun [M]; less on cool stars (.03 on the study's red dwarf), more on warm ones and in thin air (.13 on a red giant, .6 on a supergiant, as the study has them), none where no gas boils at the surface, above some 7500 K [A]. */
export const boil = (kelvin: number, gravity: number) => Math.min(.62, clamp(.15 * (kelvin / SUN_K) ** 3, .03, .25) * (1 + 1.8 * (1 - smooth(1.2, 3.5, Math.log10(100 * gravity)))) + .45 * slack(gravity)) * (1 - smooth(7000, 8000, kelvin));
/** Life of a granule, s: 8 minutes on the Sun [M], longer as they are wider over the speed of sound [A]. */
export const boilS = (kelvin: number, gravity: number) => 480 * Math.sqrt(kelvin / SUN_K) * SUN_G / gravity;
/** Share of the star under spots: from the turning over the time a cell of gas takes to turn over; .3 at most, .1 % for the Sun [A: shape of the law of activity]. */
export function spotted(kelvin: number, dayS: number): number {
  const overturn = kelvin > 6600 ? 0 : 12 + 58 * (1 - smooth(3200, 5800, kelvin));
  return overturn ? .3 * Math.min(1, (dayS / DAY / overturn / .13) ** -2) * (1 - smooth(6200, 6600, kelvin)) : 0;
}
/** Light of umbra and penumbra over the quiet surface's. Umbra cooler by 250 K on the coolest stars, 1700 K on the Sun (Berdyugina 2005 as cloud/stars-look-3 has it, from memory). */
export function spotLight(kelvin: number): [umbra: number, penumbra: number] {
  const d = 250 + 1450 * smooth(2600, 5800, kelvin);
  return [(1 - d / kelvin) ** 4, (1 - .26 * d / kelvin) ** 4];
}

export interface Spot { at: V3; radius: number }
export interface Flare { at: V3; along: V3; size: number; share: number }
/** A pole under the surface: where, and its strength over the peak field of 3000 G times its depth squared. */
export interface Pole { at: V3; strength: number }
/** What the study's rules are asked for, from the share a star has under spots. Its red dwarf has .09: radius .05, belts 10 to 55 degrees, .12 of it in one spot near the pole. Radii go with the root of the share, so the number of spots stays; belts and polar spot shrink towards the Sun's [A: the way between]. */
export const spotLaw = (cover: number): SpotLaw => ({ cover, size: .05 * Math.sqrt(cover / .09), belts: [10 - 4 * (1 - smooth(.002, .09, cover)), 28 + 27 * smooth(.002, .09, cover)], polar: .12 * smooth(.02, .09, cover), life: 60 });
/** Spots and the poles under them, on the star's own axes, by the study's rules (sun-groups.ts, spotSet). */
export function spotsAt(look: StarLook, kelvin: number, t: Moment): { spots: Spot[]; poles: Pole[]; /** typical radius of a leader */ size: number } {
  const cover = spotted(kelvin, look.day) * Math.max(0, 1 - 1.2 * slack(look.gravity));
  if (cover < 3e-5) return { spots: [], poles: [], size: .01 };
  const law = spotLaw(cover), chance = (...a: number[]): Draw => { const c = new Chance((look.seed ^ Math.imul(a[0]!, 0x9e3779b1)) >>> 0, (Math.imul((a[1] ?? 0) + 1, 0x85ebca6b) ^ Math.imul((a[2] ?? 0) + 1, 0xc2b2ae35)) >>> 0); let k = 0; return { u: () => c.u(1, k++), n: () => c.n(2, k++) }; };
  const { spots, poles } = spotSet(law, seconds(t) / DAY, TAU * new Chance(look.seed >>> 0, 0x57a7).u(1), chance);
  // The strongest first: should there be too many, the smallest pores go.
  poles.sort((a, b) => Math.abs(b.strength) - Math.abs(a.strength)); spots.sort((a, b) => b.radius - a.radius);
  return { spots, poles: poles.slice(0, POLES), size: law.size };
}
/** Flares burning at a moment, over the widest spots: up in a minute, down in ten, two ribbons of gas near 9500 K [M, from memory: white light flares of red dwarfs]. */
export function flaresAt(look: StarLook, kelvin: number, spots: readonly Spot[], t: Moment): Flare[] {
  const cover = spotted(kelvin, look.day), out: Flare[] = [];
  if (!spots.length) return out;
  for (let k = 0; k < FLARES; k++) {
    const w = window(t, steps(3600 * 3), steps(1800 * k + 137)), [lo, hi] = words(w.number), c = new Chance((lo ^ Math.imul(look.seed, 0x27d4eb2f) ^ (k + 1)) >>> 0, hi);
    // One a window for the most active stars, one in a hundred for the Sun [A].
    if (c.u(1) > clamp(cover * 6, .001, .9)) continue;
    const s = spots[Math.floor(c.u(2) * Math.min(spots.length, 6))]!, since = (w.share - .5 * c.u(3)) * 10800, left = smooth(0, .1, 1 - w.share), share = left * (since < 0 ? 0 : since < 60 ? since / 60 : det.exp(-(since - 60) / (300 + 600 * c.u(4))));
    if (share < 1e-3) continue;
    const turn = TAU * c.u(5), e: V3 = Math.abs(s.at[2]) < .9 ? [-s.at[1], s.at[0], 0] : [0, -s.at[2], s.at[1]], l = Math.sqrt(e[0] ** 2 + e[1] ** 2 + e[2] ** 2), a = e.map(x => x / l) as V3, b: V3 = [s.at[1] * a[2] - s.at[2] * a[1], s.at[2] * a[0] - s.at[0] * a[2], s.at[0] * a[1] - s.at[1] * a[0]];
    out.push({ at: s.at, along: a.map((x, i) => x * det.cos(turn) + b[i]! * det.sin(turn)) as V3, size: clamp(1.4 * s.radius * (.5 + c.u(6)), .004, .16), share });
  }
  return out;
}

/** The next moment, within ninety days, at which a flare burns brightly, and where on the star's own axes. */
export function nextFlare(look: StarLook, kelvin: number, from: Moment, spots: (t: Moment) => readonly Spot[] = t => spotsSeen(look, kelvin, t).spots): { time: Moment; at: V3 } | null {
  for (let i = 0; i < 90 * 144; i++) {
    const time = from + steps(600 * i), f = flaresAt(look, kelvin, spots(time), time)[0];
    if (f && f.share > .5) return { time, at: f.at };
  }
  return null;
}

/**
 * Light a star's surface of this temperature sends out, nMgy per steradian: a black body, but for cool stars, whose molecules (titanium oxide above all) take the blue and
 * green away: what is left has the hue of a cooler body, .8 of the temperature from 3600 K down, as Betelgeuse's colours say (from memory, cloud/stars-look-3). All the
 * light together stays sigma T^4, so what is taken there leaves in the infrared.
 */
export function leaves(kelvin: number, um: number, z = 0): number {
  const h = .8 + .2 * clamp((kelvin - 3600) / 1200, 0, 1);
  return h === 1 ? radiance(kelvin, um, z) : radiance(h * kelvin, um, z) / h ** 4;
}
/** Light of a surface at a temperature over that of the star's mean surface, by channel, as logarithms: rows evenly in ln T from a third to four times the star's own. */
export const HEAT_FROM = Math.log(1 / 3), HEAT_TO = Math.log(4);
export const heatRow = (kelvin: number, bands: Bands, i: number): V3 => {
  const T = kelvin * Math.exp(HEAT_FROM + (HEAT_TO - HEAT_FROM) * i / (HEATS - 1));
  return [0, 1, 2].map(c => {
    let a = 0, b = 0;
    for (const [um, w] of bands.channels[c]!) { a += w * leaves(T, um, bands.z); b += w * leaves(kelvin, um, bands.z); }
    return Math.log(Math.max(a, 1e-300) / Math.max(b, 1e-300));
  }) as V3;
};

/**
 * Light of the hot gas round a star, nMgy per steradian for a column as long as the star's radius at the density of its foot: thin gas of millions of degrees by the law
 * of free-free light. In all it sends out a thousandth of the star's light on the most active stars, a millionth on the Sun [M: both ends; the power between A]. Lines of
 * iron and the like, most of the light below 10 nm wide of it, are left out: a picture in extreme ultraviolet is too faint.
 */
export function hotGas(kelvin: number, cover: number, radiusM: number, bands: Bands): V3 {
  const x = Math.min(1, cover / .3), T = 1.5e6 * (1 + 6 * Math.sqrt(x)), watts = 4 * Math.PI * radiusM ** 2 * 5.670374e-8 * kelvin ** 4 * 1e-3 * x ** 1.25;
  // Spread over a shell of a tenth of the radius; per steradian.
  const each = watts / (16 * Math.PI ** 2 * radiusM ** 2 * .1);
  return [0, 1, 2].map(c => bands.channels[c]!.reduce((a, [um, w]) => { const nu = 299792458 / (um * 1e-6) * (1 + bands.z), y = 4.799243e-11 * nu / T; return a + w * each * y / nu * Math.exp(-Math.min(y, 700)) / 3.631e-32 / (1 + bands.z) ** 3; }, 0)) as V3;
}

/** The last few of what does not change from picture to picture, by all that it follows from: a star's own objects are new in each picture. */
function kept<T>(most: number) {
  const all = new Map<string, T>();
  return (key: string, make: () => T): T => {
    let v = all.get(key);
    if (v === undefined) { v = make(); if (all.size >= most) all.delete(all.keys().next().value!); all.set(key, v); }
    return v;
  };
}
const spotsKept = kept<ReturnType<typeof spotsAt>>(8), heatsKept = kept<Float32Array>(16);
/** Spots move and grow in steps of a three thousandth of a group's shortest life, some minutes: a hundredth of their size at most. The steps are those of the clock, so a moment looks the same however it was reached. */
export function spotsSeen(look: StarLook, kelvin: number, t: Moment): ReturnType<typeof spotsAt> {
  const cover = spotted(kelvin, look.day), step = steps(DAY * .6 * (12 + 60 * Math.min(1, cover * 10)) / 3000), n = window(t, step).number;
  return spotsKept(`${look.seed} ${look.gravity} ${look.day} ${kelvin} ${n}`, () => spotsAt(look, kelvin, n * step));
}
/** Heats of a star by row, four numbers each. */
export const heatsOf = (kelvin: number, bands: Bands) => heatsKept(`${kelvin} ${JSON.stringify(bands)}`, () => Float32Array.from(Array.from({ length: HEATS }, (_, i) => [...heatRow(kelvin, bands, i), 0]).flat()));

/** Struct StarFlare: direction and half length; the ribbons' way and the share still burning. */
export const FlareRows = new Table('FLARE', { at: ['x', 'y', 'z', 'size'], along: ['x', 'y', 'z', 'share'] } as const);
/** Struct Star of kinds/star/shaders/star.wgsl. */
export const StarRows = new Table('STAR', {
  x: ['x', 'y', 'z', 'ball'], y: ['x', 'y', 'z', 'spots'], z: ['x', 'y', 'z', 'flares'], grain: ['width', 'boil', 'quiet', 'seed'], clock: ['share', 'turns', 'spot', 'hot'],
  dark: ['umbra', 'penumbra', 'faculae', 'thread'], hot: ['r', 'g', 'b', 'thins'], spot: POLES, flare: FlareRows.rows * FLARES, heat: HEATS,
} as const);
export const STAR_ROWS = StarRows.rows;
const xyz = (v: ArrayLike<number>) => ({ x: v[0]!, y: v[1]!, z: v[2]! });
export function starRows(s: Sphere, look: StarLook, row: number, view: (v: readonly number[]) => V3, bands: Bands, t: Moment, out = new Float32Array(STAR_ROWS * 4)): Float32Array {
  out.fill(0);
  const T = s.temperatureK, g = granule(T, look.gravity, s.radiusM), { spots, poles, size } = spotsSeen(look, T, t), flares = flaresAt(look, T, spots, t), [umbra, penumbra] = spotLight(T), clock = window(t, steps(2 * boilS(T, look.gravity)));
  // About a fifth of a spot is umbra; what the spots keep back the quiet surface gives.
  const dark = spots.reduce((a, p) => a + (1 - Math.cos(p.radius)) / 2 * (.22 * (1 - umbra) + .78 * (1 - penumbra)), 0);
  const axis = (i: number) => xyz(view(look.axes.slice(3 * i, 3 * i + 3))), gas = hotGas(T, spotted(T, look.day), s.radiusM, bands);
  StarRows.writeSome({
    x: { ...axis(0), ball: row }, y: { ...axis(1), spots: poles.length }, z: { ...axis(2), flares: flares.length },
    grain: { width: g, boil: boil(T, look.gravity), quiet: 1 / (1 - Math.min(dark, .6)), seed: (look.seed >>> 0) % 4096 },
    clock: { share: clock.share, turns: words(clock.number)[0] % 65536, spot: size, hot: Math.min(Math.log(9500 / T), HEAT_TO) },
    dark: { umbra, penumbra, faculae: .25 * (1 - smooth(6600, 7500, T)), thread: Math.max(.14 * Math.min(g, .02), 1.2e-4) },
    hot: { r: gas[0]!, g: gas[1]!, b: gas[2]!, thins: .1 * Math.min(4, T / SUN_K * SUN_G / look.gravity * SUN_M / s.radiusM) }, heat: heatsOf(T, bands),
  }, out);
  poles.forEach((p, i) => out.set([...p.at, p.strength], StarRows.float('spot') + 4 * i));
  flares.forEach((f, i) => FlareRows.writeSome({ at: { ...xyz(f.at), size: f.size }, along: { ...xyz(f.along), share: f.share } }, out, StarRows.at.flare + FlareRows.rows * i));
  return out;
}

export const starPart: TracePart = { id: 'star', module: starWgsl, at: {
  begin: 'star_lane = (id.y % 8u) * 8u + id.x % 8u;',
  leaving: 'if (b.star > 0.5) { let k = star_of(b.id); if (k < STARS) { return star_light(b, k, normal, mu); } }',
  over: 'if (b.star > 0.5 && r_px > STAR_PX) { let k = star_of(b.id); if (k < STARS) { light += through * star_corona(b, k, d, sin_t, cos_t); } }',
} };
export class StarLayer implements PartLayer {
  readonly part = starPart; private readonly data: GPUBuffer; private readonly rows = new Float32Array(STARS * STAR_ROWS * 4);
  constructor(private readonly device: GPUDevice) { this.data = device.createBuffer({ label: 'star surfaces', size: this.rows.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); }
  static wanted(scene: BodyScene) { return scene.spheres.some(s => s.star); }
  wanted(scene: BodyScene) { return StarLayer.wanted(scene); }
  entries(): GPUBindGroupEntry[] { return [{ binding: 19, resource: { buffer: this.data } }]; }
  /** The two stars that look widest; the others stay plain discs. */
  write(f: BodyFrame, bands: Bands, scene: BodyScene): void {
    const wide = f.order.map((s, row) => ({ s, row, a: s.radiusM / Math.hypot(...f.eyeKm[row]!) })).filter(x => x.s.star).sort((x, y) => y.a - x.a || (x.s.id < y.s.id ? -1 : 1)).slice(0, STARS);
    this.rows.fill(0);
    for (let k = 0; k < STARS; k++) { this.rows[k * STAR_ROWS * 4 + StarRows.float('x', 'ball')] = -1; const x = wide[k]; if (x) starRows(x.s, x.s.star!, x.row, f.view, bands, scene.time, this.rows.subarray(k * STAR_ROWS * 4, (k + 1) * STAR_ROWS * 4)); }
    this.device.queue.writeBuffer(this.data, 0, this.rows);
  }
  destroy(): void { this.data.destroy(); }
}
