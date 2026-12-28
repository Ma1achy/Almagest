import latticeWgsl from '../../../core/random/lattice.wgsl?raw';
import { luminosityW } from '../../../core/physics/light/stellar';
import { planckKelvinS } from '../../../core/physics/light/planck';
import { lightSpeedMS } from '../../../core/physics/constants';
import { Table } from '../../../core/memory/table';
import starWgsl from './shaders/star.wgsl?raw';
import { SUN_K, SUN_M } from '../../../universe/systems/record';
import { Chance, clamp, smooth } from '../../../universe/systems/chance';
import * as det from '../../../core/math/det';
import { steps, window, words, type Moment } from '../../../universe/time/clock';
import type { Bands } from '../../../core/physics/light/emission/bands';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { boil, boilS, granule, kept, POLES, spotsSeen, spotted, SUN_G, type Spot } from '../../../makers/cosmos/magnetism/star/spots';
import type { TracePart } from '../../../engine/render/worlds/trace-part.gpu';
import { radiance } from '../../../core/physics/light/planck';
import { spotLight, type StarLook } from '../../../makers/cosmos/magnetism/star/look';
import { type Sphere } from '../../../engine/simulate/worlds/scene';

export { boil, boilS, granule, POLES, slack, spotsAt, spotsSeen, spotted } from '../../../makers/cosmos/magnetism/star/spots';
export const starLayout = { FLARES: 4, STARS: 2, HEATS: 32 } as const;
export const { FLARES, STARS, HEATS } = starLayout;
const TAU = 2 * Math.PI;

export interface Flare { at: Vector3; along: Vector3; size: number; share: number }
// source: ESTIMATE, red-dwarf white-light flares (~9500 K)
export function flaresAt(look: StarLook, kelvin: number, spots: readonly Spot[], t: Moment): Flare[] {
  const cover = spotted(kelvin, look.day), out: Flare[] = [];
  if (!spots.length) return out;
  for (let k = 0; k < FLARES; k++) {
    const w = window(t, steps(3600 * 3), steps(1800 * k + 137)), [lo, hi] = words(w.number), c = new Chance((lo ^ Math.imul(look.seed, 0x27d4eb2f) ^ (k + 1)) >>> 0, hi);
    // source: ESTIMATE, flare rate per window
    if (c.u(1) > clamp(cover * 6, .001, .9)) continue;
    const s = spots[Math.floor(c.u(2) * Math.min(spots.length, 6))]!, since = (w.share - .5 * c.u(3)) * 10800, left = smooth(0, .1, 1 - w.share), share = left * (since < 0 ? 0 : since < 60 ? since / 60 : det.exp(-(since - 60) / (300 + 600 * c.u(4))));
    if (share < 1e-3) continue;
    const turn = TAU * c.u(5), e: Vector3 = Math.abs(s.at[2]) < .9 ? [-s.at[1], s.at[0], 0] : [0, -s.at[2], s.at[1]], l = Math.sqrt(e[0] ** 2 + e[1] ** 2 + e[2] ** 2), a = e.map(x => x / l) as Vector3, b: Vector3 = [s.at[1] * a[2] - s.at[2] * a[1], s.at[2] * a[0] - s.at[0] * a[2], s.at[0] * a[1] - s.at[1] * a[0]];
    out.push({ at: s.at, along: a.map((x, i) => x * det.cos(turn) + b[i]! * det.sin(turn)) as Vector3, size: clamp(1.4 * s.radius * (.5 + c.u(6)), .004, .16), share });
  }
  return out;
}

export function nextFlare(look: StarLook, kelvin: number, from: Moment, spots: (t: Moment) => readonly Spot[] = t => spotsSeen(look, kelvin, t).spots): { time: Moment; at: Vector3 } | null {
  for (let i = 0; i < 90 * 144; i++) {
    const time = from + steps(600 * i), f = flaresAt(look, kelvin, spots(time), time)[0];
    if (f && f.share > .5) return { time, at: f.at };
  }
  return null;
}

// source: ESTIMATE, cloud/stars-look-3 (Betelgeuse TiO); nMgy/sr
export function leaves(kelvin: number, um: number, z = 0): number {
  const h = .8 + .2 * clamp((kelvin - 3600) / 1200, 0, 1);
  return h === 1 ? radiance(kelvin, um, z) : radiance(h * kelvin, um, z) / h ** 4;
}
export const HEAT_FROM = Math.log(1 / 3), HEAT_TO = Math.log(4);
export const heatRow = (kelvin: number, bands: Bands, i: number): Vector3 => {
  const T = kelvin * Math.exp(HEAT_FROM + (HEAT_TO - HEAT_FROM) * i / (HEATS - 1));
  return [0, 1, 2].map(c => {
    let a = 0, b = 0;
    for (const [um, w] of bands.channels[c]!) { a += w * leaves(T, um, bands.z); b += w * leaves(kelvin, um, bands.z); }
    return Math.log(Math.max(a, 1e-300) / Math.max(b, 1e-300));
  }) as Vector3;
};

// source: ESTIMATE, 1e-3 (active) to 1e-6 (Sun) L_star; nMgy/sr
export function hotGas(kelvin: number, cover: number, radiusM: number, bands: Bands): Vector3 {
  const x = Math.min(1, cover / .3), T = 1.5e6 * (1 + 6 * Math.sqrt(x)), watts = luminosityW(radiusM, kelvin) * 1e-3 * x ** 1.25;
  const each = watts / (16 * Math.PI ** 2 * radiusM ** 2 * .1);
  return [0, 1, 2].map(c => bands.channels[c]!.reduce((a, [um, w]) => { const nu = lightSpeedMS / (um * 1e-6) * (1 + bands.z), y = planckKelvinS * nu / T; return a + w * each * y / nu * Math.exp(-Math.min(y, 700)) / 3.631e-32 / (1 + bands.z) ** 3; }, 0)) as Vector3;
}

const heatsKept = kept<Float32Array>(16);
export const heatsOf = (kelvin: number, bands: Bands) => heatsKept(`${kelvin} ${JSON.stringify(bands)}`, () => Float32Array.from(Array.from({ length: HEATS }, (_, i) => [...heatRow(kelvin, bands, i), 0]).flat()));

export const FlareRows = new Table('FLARE', { at: ['x', 'y', 'z', 'size'], along: ['x', 'y', 'z', 'share'] } as const);
export const StarRows = new Table('STAR', {
  x: ['x', 'y', 'z', 'ball'], y: ['x', 'y', 'z', 'spots'], z: ['x', 'y', 'z', 'flares'], grain: ['width', 'boil', 'quiet', 'seed'], clock: ['share', 'turns', 'spot', 'hot'],
  dark: ['umbra', 'penumbra', 'faculae', 'thread'], hot: ['r', 'g', 'b', 'thins'], spot: POLES, flare: FlareRows.rows * FLARES, heat: HEATS,
} as const);
export const STAR_ROWS = StarRows.rows;
const xyz = (v: ArrayLike<number>) => ({ x: v[0]!, y: v[1]!, z: v[2]! });
export function starRows(s: Sphere, look: StarLook, row: number, view: (v: readonly number[]) => Vector3, bands: Bands, t: Moment, out = new Float32Array(STAR_ROWS * 4)): Float32Array {
  out.fill(0);
  const T = s.temperatureK, g = granule(T, look.gravity, s.radiusM), { spots, poles, size } = spotsSeen(look, T, t), flares = flaresAt(look, T, spots, t), [umbra, penumbra] = spotLight(T), clock = window(t, steps(2 * boilS(T, look.gravity)));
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

export const starPart: TracePart = { id: 'star', shares: [latticeWgsl], module: starWgsl, at: {
  begin: 'star_lane = (id.y % 8u) * 8u + id.x % 8u;',
  leaving: 'if (b.star > 0.5) { let k = star_slot(b.id); if (k < STARS) { return star_light(b, k, normal, mu); } }',
  over: 'if (b.star > 0.5 && r_px > STAR_PX) { let k = star_slot(b.id); if (k < STARS) { light += through * star_corona(b, k, d, sin_t, cos_t); } }',
} };
