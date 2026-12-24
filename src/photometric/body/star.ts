/**
 * What covers a star, from its record and the clock: granules, spots in groups, bright faculae round them, flares. First form after cloud/stars-look-3.
 * A star is a function of its seed and the moment: groups live in windows of time, granules turn on three clocks, nothing is remembered.
 * Shares of light are over the mean surface's, and the mean over the ball stays 1 but for flares, so a star keeps its light when its surface shows.
 * [M] measured, [A] assumed; sources in docs/ports/port-stars-holes.md.
 */
import starWgsl from '../../shaders/photometric/body/star.wgsl?raw';
import { DAY, SUN_K } from '../../universe/systems/record';
import { Chance, clamp, smooth } from '../../universe/systems/chance';
import * as det from '../../universe/det';
import { phase, rate, steps, window, words, type Moment } from '../../universe/clock';
import type { Bands, BodyFrame } from './frame';
import type { V3 } from './light';
import type { PartLayer, TracePart } from './parts';
import { radiance, type BodyScene, type Sphere } from './scene';

export interface StarLook {
  seed: number;
  /** m s-2 at the surface. */
  gravity: number;
  /** Seconds a turn: fast ones are spotted. */
  day: number;
  /** Its axes now as rows on the system's: first meridian, middle, pole (as Sphere.spin.axes). */
  axes: number[];
}
export const SPOTS = 96, FLARES = 4, STARS = 2, HEATS = 32;
const SUN_G = 274, TAU = 2 * Math.PI;

/** Size of a granule over the star's radius: 1.34 Mm on the Sun [M], growing with the height over which the gas thins, T / g [A: linear]. */
export const granule = (kelvin: number, gravity: number, radiusM: number) => Math.min(.2, 1.34e6 * (kelvin / SUN_K) * (SUN_G / gravity) / radiusM);
/** Spread of the light among granules: .15 on the Sun [M]; less on cool stars, more on warm ones, none where no gas boils at the surface, above some 7500 K [A]. */
export const boil = (kelvin: number) => clamp(.15 * (kelvin / SUN_K) ** 3, .02, .25) * (1 - smooth(7000, 8000, kelvin));
/** Life of a granule, s: 8 minutes on the Sun [M], longer as they are wider over the speed of sound [A]. */
const boilS = (kelvin: number, gravity: number) => 480 * Math.sqrt(kelvin / SUN_K) * SUN_G / gravity;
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

export interface Spot { at: V3; radius: number; kind: number }
export interface Flare { at: V3; along: V3; size: number; share: number }
const onStar = (lat: number, lon: number): V3 => [det.cos(lat) * det.cos(lon), det.cos(lat) * det.sin(lon), det.sin(lat)];
/** Spots at a moment, on the star's own axes, the widest first. Each group has a slot, and a slot its own windows of time: a group comes up in a tenth of its life and fades over the rest. */
export function spotsAt(look: StarLook, kelvin: number, t: Moment): Spot[] {
  const cover = spotted(kelvin, look.day), out: Spot[] = [], slots = 24;
  if (cover < 1e-6) return out;
  // 1.6: area of a group's four spots over its largest; .42: mean of what a group has of its full size over its life.
  const each = cover * 4 / slots / .42 / 1.6, lifeS = DAY * (12 + 60 * Math.min(1, cover * 10));
  for (let k = 0; k < slots; k++) {
    const own = new Chance(look.seed >>> 0, 0x57a7), w = window(t, steps(lifeS * (.6 + .8 * own.u(1, k, 0))), steps(lifeS * own.u(1, k, 1))), [lo, hi] = words(w.number), c = new Chance((lo ^ Math.imul(look.seed, 0x9e3779b1) ^ Math.imul(k + 1, 0x85ebca6b)) >>> 0, hi);
    const size = Math.sqrt(each) * det.exp(.5 * c.n(1)), grown = Math.sqrt(smooth(0, .1, w.share) * (1 - smooth(.15, 1, w.share))), r = Math.min(.45, size) * grown, north = c.u(2) < .5 ? -1 : 1;
    if (r < 1e-4) continue;
    // Belts of latitude; the fastest turners have theirs near the poles.
    const lat = north * clamp(.35 + .9 * smooth(.02, .3, cover) * c.u(3) + .12 * c.n(4), .05, 1.4), tilt = .27 * lat + .2 * c.n(5), gap = 2.6 * r;
    // The equator gains on the poles: .2 of a turn at most in a group's life.
    const lon = TAU * (c.u(6) - .2 * w.share * det.sin(lat) ** 2), across = (a: number, b: number): V3 => onStar(clamp(lat - (a * det.sin(tilt) + b * det.cos(tilt)) * north, -1.5, 1.5), lon + (a * det.cos(tilt) - b * det.sin(tilt)) / Math.max(det.cos(lat), .08));
    out.push({ at: across(gap / 2, 0), radius: r, kind: c.u(7) });
    for (let i = 0; i < 3; i++) out.push({ at: across(-gap / 2 + .7 * r * c.n(8, i) * (i ? 1 : .3), .5 * r * c.n(9, i)), radius: r * [.62, .38, .25][i]! * (.8 + .4 * c.u(10, i)), kind: c.u(11, i) });
  }
  return out.sort((a, b) => b.radius - a.radius || a.kind - b.kind).slice(0, SPOTS);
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
    out.push({ at: s.at, along: a.map((x, i) => x * det.cos(turn) + b[i]! * det.sin(turn)) as V3, size: clamp(s.radius * (.5 + c.u(6)), .004, .12), share });
  }
  return out;
}

/** Light of a surface at a temperature over that of the star's mean surface, by channel, as logarithms: rows evenly in ln T from a third to four times the star's own. */
export const HEAT_FROM = Math.log(1 / 3), HEAT_TO = Math.log(4);
export const heatRow = (kelvin: number, bands: Bands, i: number): V3 => {
  const T = kelvin * Math.exp(HEAT_FROM + (HEAT_TO - HEAT_FROM) * i / (HEATS - 1));
  return [0, 1, 2].map(c => {
    let a = 0, b = 0;
    for (const [um, w] of bands.channels[c]!) { a += w * radiance(T, um, bands.z); b += w * radiance(kelvin, um, bands.z); }
    return Math.log(Math.max(a, 1e-300) / Math.max(b, 1e-300));
  }) as V3;
};

/** Rows of one star in the shader: head, spots, flares (2 each), heats. */
export const STAR_ROWS = 6 + SPOTS + 2 * FLARES + HEATS;
export function starRows(s: Sphere, look: StarLook, row: number, view: (v: readonly number[]) => V3, bands: Bands, t: Moment, out = new Float32Array(STAR_ROWS * 4)): Float32Array {
  out.fill(0);
  const T = s.temperatureK, g = granule(T, look.gravity, s.radiusM), life = boilS(T, look.gravity), spots = spotsAt(look, T, t), flares = flaresAt(look, T, spots, t), [umbra, penumbra] = spotLight(T);
  // Umbra is half of a spot's radius; what the spots keep back the quiet surface gives.
  const dark = spots.reduce((a, p) => a + (1 - Math.cos(p.radius)) / 2 * (.26 * (1 - umbra) + .74 * (1 - penumbra)), 0);
  for (let i = 0; i < 3; i++) out.set(view(look.axes.slice(3 * i, 3 * i + 3)), 4 * i);
  out[3] = row; out[7] = spots.length; out[11] = flares.length;
  out.set([g, boil(T), 1 / (1 - Math.min(dark, .6)), (look.seed >>> 0) % 4096], 12);
  // Three clocks that never fall in step again.
  out.set([1, 1.37, 1.93].map(k => phase(t, rate(life * 4 * k))), 16); out[19] = Math.min(Math.log(9500 / T), HEAT_TO);
  out.set([umbra, penumbra, .18 * (1 - smooth(6600, 7500, T)), 0], 20);
  spots.forEach((p, i) => out.set([...p.at, p.radius], 4 * (6 + i)));
  flares.forEach((f, i) => { out.set([...f.at, f.size], 4 * (6 + SPOTS + 2 * i)); out.set([...f.along, f.share], 4 * (6 + SPOTS + 2 * i + 1)); });
  for (let i = 0; i < HEATS; i++) out.set([...heatRow(T, bands, i), 0], 4 * (6 + SPOTS + 2 * FLARES + i));
  return out;
}

export const starPart: TracePart = { id: 'star', module: starWgsl, at: { leaving: 'if (b.star > 0.5) { let k = star_of(b.id); if (k < STARS) { return star_light(b, k, normal, mu); } }' } };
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
    for (let k = 0; k < STARS; k++) { this.rows[k * STAR_ROWS * 4 + 3] = -1; const x = wide[k]; if (x) starRows(x.s, x.s.star!, x.row, f.view, bands, scene.time, this.rows.subarray(k * STAR_ROWS * 4, (k + 1) * STAR_ROWS * 4)); }
    this.device.queue.writeBuffer(this.data, 0, this.rows);
  }
  destroy(): void { this.data.destroy(); }
}
