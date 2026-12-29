import { poresOf, type StuffSeed } from './numbers';

// source: geometric optics estimate for opaque grains larger than the wavelength. Projected area per unit solid volume is 3 / (2 diameter).
export function scatteringBed(seed: StuffSeed & { grainM: number; scatterPerM?: never }): StuffSeed {
  const solids = 1 - poresOf(seed).poresFraction;
  return { ...seed, scatterPerM: 1.5 * solids / seed.grainM, opticsSource: seed.opticsSource + ', scattering estimated from projected grain area and packing' };
}
