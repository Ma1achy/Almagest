const W_M2_HZ_PER_NMGY = 3.631e-32;

type NanomaggiesPerSteradian = number;
type NanomaggiesPerWattPerMicron = number;
export const perMicron = (um: number): NanomaggiesPerWattPerMicron => um * um * 1e-6 / 299792458 / W_M2_HZ_PER_NMGY;
// source: Planck's law with cosmological redshift
export function radiance(temperatureK: number, um: number, z = 0): NanomaggiesPerSteradian {
  const nu = 299792458 / (um * 1e-6) * (1 + z);
  return 2 * 6.62607015e-34 * nu ** 3 / 299792458 ** 2 / Math.expm1(4.799243073e-11 * nu / temperatureK) / W_M2_HZ_PER_NMGY / (1 + z) ** 3;
}
