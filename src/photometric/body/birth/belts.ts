/**
 * Debris belts and the dust between the planets of old systems, as cloud/discs-systems drew them: photoreal/tools/objects/discs-systems/belts.py, its four of `debris` and the three old ages of the
 * system of `ages` (sheets.py; key 79). The march is birth/belts.wgsl. Lengths in au, right-handed axes. Light in the old unit (optics.ts).
 */
import { Table } from '../../../engine/table';
import noiseWgsl from '../../../shaders/photometric/body/birth/noise.wgsl?raw';
import layerWgsl from '../../../shaders/photometric/body/birth/layer.wgsl?raw';
import warmWgsl from '../../../shaders/photometric/body/birth/warm.wgsl?raw';
import beltsWgsl from '../../../shaders/photometric/body/birth/belts.wgsl?raw';
import { resolveWgslModule } from '../../gpu/wgsl-modules';
import type { V3 } from '../light';
import { starSpec } from './optics';

/** r, full width at half depth, height over r, tilt; node, ellipse, direction of its near end, depth square to it; halo of blown-out grains, clumps' strength, number, direction; seed, inner edge, 1: a fan about the star, lumps. */
type Belt = readonly number[];
export interface Belts { belts: readonly Belt[]; lum: number; teff: number; /** Steps along a ray, and as many where it crosses the plane. */ steps: number }
const row = (k: Partial<Record<'r' | 'width' | 'height' | 'tilt' | 'node' | 'ecc' | 'peri' | 'tau' | 'halo' | 'clump' | 'count' | 'phase' | 'seed' | 'inner' | 'fan' | 'lump', number>>): Belt => {
  const a = { r: 100, width: 30, height: .04, tilt: 0, node: 0, ecc: 0, peri: 0, tau: 1e-3, halo: .12, clump: 0, count: 0, phase: 0, seed: 3, inner: 5, fan: 0, lump: .3, ...k };
  return [a.r, a.width, a.height, a.tilt, a.node, a.ecc, a.peri, a.tau, a.halo, a.clump, a.count, a.phase, a.seed, a.inner, a.fan, a.lump];
};
/** The generated system's two belts: icy and rocky; between the ages only their depth changes. */
const aged = (icy: number, rocky: number): Belt[] => [row({ r: 33.5615279358, width: 10.4133480986, height: .115254957349, tilt: .0516349566971, node: 5.78236028617, ecc: .00999829221849, peri: 7.41654196774, tau: icy, seed: 79, inner: 11.0735444055, lump: .25 }),
  row({ r: 3.3186313046, width: .82965782615, height: .0824471796761, tilt: .0370115696966, node: 3.13049065826, ecc: .0288934007393, peri: 3.32757304133, tau: rocky, halo: 0, seed: 110, inner: .16593156523, lump: .25 })];
export const BELTS = {
  // A needle: edge-on belt with a second, tilted plane.
  needle: { lum: 8.7, teff: 8000, steps: 64, belts: [row({ r: 105, width: 70, tau: 2.2e-3, height: .035, halo: .35 }), row({ r: 62, width: 50, tau: 1.6e-3, height: .03, tilt: 6 * Math.PI / 180 })] },
  // A narrow, off-centre ring.
  'off-centre': { lum: 16, teff: 8600, steps: 64, belts: [row({ r: 135, width: 16, tau: 2e-3, height: .02, ecc: .12, peri: 2.4, halo: .10, lump: .35 })] },
  // Two belts and clumps held by a planet.
  clumps: { lum: 6, teff: 7500, steps: 64, belts: [row({ r: 90, width: 22, tau: 1.5e-3, clump: .7, count: 2, phase: .8, height: .03 }), row({ r: 14, width: 6, tau: 2e-3, halo: 0, inner: 2 })] },
  // Five times our own zodiacal cloud.
  zodiacal: { lum: 1, teff: 5772, steps: 96, belts: [row({ r: 1, width: 1, height: 0, tau: 2e-7, halo: 0, seed: 0, inner: .03, fan: 1, lump: 0 })] },
  'age-10': { lum: .6760539161785866, teff: 4196.9174669372915, steps: 64, belts: aged(.00061266672774, .000286066628158) },
  'age-100': { lum: .6807493257218951, teff: 5533.436667700958, steps: 64, belts: aged(.000295301470406, .000137172882252) },
  'age-5000': { lum: .9747857989842639, teff: 5707.281097025456, steps: 64, belts: aged(1.01121746976e-05, 4.67567061552e-06) },
} as const satisfies Record<string, Belts>;
export type BeltKind = keyof typeof BELTS;
export const beltReach = (b: Belts) => 6 * Math.max(...b.belts.map(x => x[0]!));
/** Struct Belts of birth/belts.wgsl. */
export const BeltRows = new Table('BELTS', { near: ['x', 'y', 'z', 'away'], right: ['x', 'y', 'z', 'pixel'], up: ['x', 'y', 'z', 'width'], fwd: ['x', 'y', 'z', 'height'],
  star: ['r', 'g', 'b', 'reach'], warm: ['r', 'g', 'b', 'light'], wave: ['r', 'g', 'b'], unit: ['r', 'g', 'b'], turn: ['done:u32', 'first:u32', 'count:u32', 'steps:u32'], all: 16 } as const);
export const beltsCode = () => resolveWgslModule('body/birth/belts.wgsl', { 'body/birth/belts.wgsl': beltsWgsl, 'body/birth/noise.wgsl': noiseWgsl, 'body/birth/layer.wgsl': layerWgsl, 'body/birth/warm.wgsl': warmWgsl });
const xyz = (v: ArrayLike<number>) => ({ x: v[0]!, y: v[1]!, z: v[2]! }), rgb = (v: ArrayLike<number>) => ({ r: v[0]!, g: v[1]!, b: v[2]! });
export function beltNumbers(b: Belts, um: readonly number[], e: { near: V3; away: number; right: V3; up: V3; fwd: V3; pixel: number; width: number; height: number }): { data: Float32Array<ArrayBuffer>; unit: number[] } {
  const star = starSpec({ ...b, rim: 0 }, um).map(x => 4 * Math.PI * x), warm = um.map(u => 14387.769 / u / 5772), inner = Math.min(...b.belts.map(x => x[14] ? x[13]! : .3 * x[0]!)), deep = b.belts.reduce((a, x) => a + (x[14] ? 100 * x[7]! : 4 * x[7]!), 0), T = 278.3 * b.lum ** .25 / Math.sqrt(inner);
  // The unit: a power of two from the most that light so deep, so near the star, can send.
  const unit = um.map((_, c) => 2 ** (Math.ceil(Math.log2(deep * (star[c]! / inner ** 2 + Math.expm1(warm[c]!) / Math.expm1(Math.min(700, warm[c]! * 5772 / T))))) - 13));
  return { unit, data: BeltRows.patch({ near: { ...xyz(e.near), away: e.away }, right: { ...xyz(e.right), pixel: e.pixel }, up: { ...xyz(e.up), width: e.width }, fwd: { ...xyz(e.fwd), height: e.height },
    star: { ...rgb(star), reach: beltReach(b) }, warm: { ...rgb(warm), light: b.lum ** .25 }, wave: rgb(um), unit: rgb(unit), turn: { done: 0, first: 0, count: b.belts.length, steps: b.steps }, all: [...b.belts.flat(), ...Array<number>(64).fill(0)].slice(0, 64) }).data as Float32Array<ArrayBuffer> };
}
