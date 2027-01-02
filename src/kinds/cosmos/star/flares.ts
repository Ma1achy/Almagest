import latticeWgsl from '../../../core/random/lattice.wgsl?raw';
import { luminosityW } from '../../../core/physics/light/stellar';
import { planckKelvinS } from '../../../core/physics/light/planck';
import { lightSpeedMS } from '../../../core/physics/constants';
import { Table } from '../../../core/memory/table';
import starWgsl from './shaders/star.wgsl?raw';
import { SUN_K, SUN_M } from '../../../universe/systems/record';
import { clamp, smooth } from '../../../universe/systems/chance';
import { steps, window, words, type Moment } from '../../../universe/time/clock';
import type { Bands } from '../../../core/physics/light/emission/bands';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { boil, boilS, granule, kept, POLES, spotsSeen, spotted, SUN_G } from '../../../makers/cosmos/magnetism/star/spots';
import type { TracePart } from '../../../engine/render/worlds/trace-part.gpu';
import { coronaK, FLARE_K, FLARES, flaresAt } from './flare-law';
import { radiance } from '../../../core/physics/light/planck';
import { spotLight, type StarLook } from '../../../makers/cosmos/magnetism/star/look';
import { type Sphere } from '../../../engine/simulate/worlds/scene';

export { boil, boilS, granule, POLES, slack, spotsAt, spotsSeen, spotted } from '../../../makers/cosmos/magnetism/star/spots';
export const starLayout = { FLARES, STARS: 2, HEATS: 32 } as const;
export const { STARS, HEATS } = starLayout;
export { FLARES };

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
  const x = Math.min(1, cover / .3), T = coronaK(cover), watts = luminosityW(radiusM, kelvin) * 1e-3 * x ** 1.25;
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
    clock: { share: clock.share, turns: words(clock.number)[0] % 65536, spot: size, hot: Math.min(Math.log(FLARE_K / T), HEAT_TO) },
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
