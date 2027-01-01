import { solarLuminosityErgS } from '../../../../../core/physics/constants';
import { PC, T_CMB, integrateLog, nuOfUm, planck } from '../../../../../core/physics/light/spectrum/domain';
import { dustOptics } from '../../../../../core/physics/light/spectrum/opacity';
import { broken } from '../../../../../core/result';

// source: Kirchhoff's law for optically thin grains, Lν = 4π Cabs Bν. Integrate from radio through the near UV to bracket cold and sublimating grains.
const lowestHz = nuOfUm(1e5);
const highestHz = nuOfUm(.1);
const opacity = new Map<number, number>();
const powerPerVisualPc2 = (temperatureK: number) =>
  (4 * Math.PI * (PC * PC) / (1e6 * solarLuminosityErgS)) * integrateLog(frequencyHz => {
    let absorption = opacity.get(frequencyHz);
    if (absorption === undefined) {
      const grain = dustOptics(frequencyHz);
      absorption = grain.k * (1 - grain.albedo);
      opacity.set(frequencyHz, absorption);
    }
    return absorption * planck(frequencyHz, temperatureK);
  }, lowestHz, highestHz);

const cmbPowerPerVisualPc2 = powerPerVisualPc2(T_CMB);

export function dustIrLuminosity(temperatureK: number, visualAreaPc2: number): number {
  return visualAreaPc2 * (powerPerVisualPc2(temperatureK) - cmbPowerPerVisualPc2);
}

export function equilibriumDustKelvin(absorbed1e6Lsun: number, visualAreaPc2: number): number {
  if (absorbed1e6Lsun === 0) return T_CMB;
  const target = cmbPowerPerVisualPc2 + absorbed1e6Lsun / visualAreaPc2;
  if (!(absorbed1e6Lsun > 0 && visualAreaPc2 > 0 && Number.isFinite(target))) {
    return broken('Supply finite positive absorbed power per dust cross section.');
  }
  let low = T_CMB, high = 2 * low;
  while (powerPerVisualPc2(high) < target) high *= 2;
  for (;;) {
    const mid = (low + high) * .5;
    if (mid === low || mid === high) return mid;
    if (powerPerVisualPc2(mid) < target) low = mid;
    else high = mid;
  }
}
