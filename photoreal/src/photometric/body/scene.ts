/**
 * A star system: spheres that shine and spheres that are lit (docs/planet-architecture.md, step 1). Positions are metres in
 * the system's own frame, on scene axes, in double precision. Colours are not stored: every band's light comes from a temperature.
 */
import { PC_PER_KM, childFrame, type Frame } from '../../rosse-core/frames';
import { galacticDirection, SUN_POSITION, MILKY_WAY_KPC_PER_UNIT } from '../milky-way';
import { sceneFrame } from '../scene/frames';
import type { V3 } from './light';

export interface Sphere {
  id: string;
  position: V3;
  radiusM: number;
  temperatureK: number;
  /** Share of light a lit sphere sends back, the same in all directions and bands. A sphere without it is a star. */
  albedo?: number;
}
export interface BodyScene {
  frame: Frame;
  spheres: Sphere[];
  /** Sources whose disc is cut finely: the strongest in the bands in use. The others get few strips. */
  detailed: number;
}

export const AU_M = 149597870700;
export const SUN_RADIUS_M = 6.957e8;
/** 1 nMgy, W m-2 Hz-1. */
const NMGY = 3.631e-32;

/** Black-body radiance at an observed wavelength (um), nMgy per steradian. */
export function radiance(temperatureK: number, um: number, z = 0): number {
  const nu = 299792458 / (um * 1e-6) * (1 + z);
  return 2 * 6.62607015e-34 * nu ** 3 / 299792458 ** 2 / Math.expm1(4.799243073e-11 * nu / temperatureK) / NMGY / (1 + z) ** 3;
}

/**
 * Linear limb darkening of a grey atmosphere in radiative balance: the disc shows the layer at optical depth mu, where
 * T^4 = 3/4 Teff^4 (mu + 2/3). At 0.55 um it gives the Sun 0.67 (seen: about 0.6), at 10 um 0.23.
 */
export const limbDarkening = (teffK: number, um: number, z = 0): number =>
  1 - radiance(teffK * 0.5 ** 0.25, um, z) / radiance(teffK * 1.25 ** 0.25, um, z);

/** One plain world with a moon under two suns, at the place of alpha Centauri. The suns are invented, not that pair. */
export function twoSuns(): BodyScene {
  const pc = 1.3459, dir = galacticDirection(315.734, -0.681), k = pc / (1e3 * MILKY_WAY_KPC_PER_UNIT);
  const frame = childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id: 'two-suns', kind: 'system', unitPc: PC_PER_KM / 1e3,
    offset: SUN_POSITION.map((x, i) => x + dir[i]! * k) as V3, radius: 40 * AU_M });
  const world: V3 = [1.7 * AU_M, 0, 0], a: V3 = [0.09 * AU_M, 0.1 * AU_M, 0], b: V3 = [-0.18 * AU_M, -0.2 * AU_M, 0];
  // On the line to the first sun: its shadow falls on the world.
  const to = a.map((x, i) => x - world[i]!), d = Math.hypot(...to);
  return { frame, detailed: 2, spheres: [
    { id: 'sun a', position: a, radiusM: 1.2 * SUN_RADIUS_M, temperatureK: 6500 },
    { id: 'sun b', position: b, radiusM: 1.9 * SUN_RADIUS_M, temperatureK: 4300 },
    { id: 'world', position: world, radiusM: 6.371e6, temperatureK: 290, albedo: 0.3 },
    { id: 'moon', position: world.map((x, i) => x + to[i]! / d * 4e8 + (i === 2 ? 1.5e6 : 0)) as V3, radiusM: 1.7374e6, temperatureK: 290, albedo: 0.12 },
  ] };
}
