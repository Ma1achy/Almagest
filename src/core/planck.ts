/** The black-body law, for everything warm. It imports nothing. */

/** 1 nMgy, W m-2 Hz-1. */
const NMGY = 3.631e-32;
// source: Planck law, h/k in K s.
const PLANCK_OVER_BOLTZMANN = 4.799243073e-11;

/** A watt a micrometre at a wavelength, um, in the unit of `radiance`. */
export const perMicron = (um: number): number => um * um * 1e-6 / 299792458 / NMGY;
/** Black-body radiance at an observed wavelength (um), nMgy per steradian. */
export function radiance(temperatureK: number, um: number, z = 0): number {
  const nu = 299792458 / (um * 1e-6) * (1 + z);
  return 2 * 6.62607015e-34 * nu ** 3 / 299792458 ** 2 / Math.expm1(PLANCK_OVER_BOLTZMANN * nu / temperatureK) / NMGY / (1 + z) ** 3;
}

// source: Planck ratio at equal frequency, factoring exp(hν/kT) out of both expm1 terms.
export function radianceRatio(temperatureK: number, referenceK: number, um: number, z = 0): number {
  const energyK = PLANCK_OVER_BOLTZMANN * 299792458 / (um * 1e-6) * (1 + z);
  const x = energyK / temperatureK, ref = energyK / referenceK;
  return Math.exp(ref - x) * Math.expm1(-ref) / Math.expm1(-x);
}
