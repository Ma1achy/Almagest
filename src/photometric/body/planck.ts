/** The black-body law, for everything warm. It imports nothing. */

/** 1 nMgy, W m-2 Hz-1. */
const NMGY = 3.631e-32;

/** A watt a micrometre at a wavelength, um, in the unit of `radiance`. */
export const perMicron = (um: number): number => um * um * 1e-6 / 299792458 / NMGY;
/** Black-body radiance at an observed wavelength (um), nMgy per steradian. */
export function radiance(temperatureK: number, um: number, z = 0): number {
  const nu = 299792458 / (um * 1e-6) * (1 + z);
  return 2 * 6.62607015e-34 * nu ** 3 / 299792458 ** 2 / Math.expm1(4.799243073e-11 * nu / temperatureK) / NMGY / (1 + z) ** 3;
}
