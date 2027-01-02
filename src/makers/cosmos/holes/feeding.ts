import { exp, log } from '../../../core/math/det';
import { lightSpeedMS, parsecM, solarMassKg } from '../../../core/physics/constants';
import { EDDINGTON_W_PER_MSUN } from '../../../core/physics/light/stellar';
import { DISCS, gravityRadius, type DiscState } from '../../../universe/systems/stars/hole';
import { YEAR_S } from '../../../universe/time/clock';

export interface Feeding {
  readonly cosmicGyr: number;
  readonly massSun: number;
  readonly eddington: number;
  readonly spin: number;
  readonly discState: DiscState;
  readonly luminosityW: number;
  readonly inflowKgS: number;
  readonly jetPowerW: number;
  readonly windKgS: number;
  readonly windSpeedMS: number;
  readonly torusCover: number;
  readonly dustRadiusM: number;
}

const restEnergyPerKg = lightSpeedMS ** 2;
const eddingtonTimeS = solarMassKg * restEnergyPerKg / EDDINGTON_W_PER_MSUN;
export const durationS = (fromGyr: number, toGyr: number) => (toGyr - fromGyr) * 1e9 * YEAR_S;

// source: Bardeen 1970, coherent prograde accretion from rest. d ln(1+E_isco) = -L dt/(M c²), r_isco = 2/[3(1-E²)]. Thorne 1974 photon capture limit.
const initialEnergy = Math.sqrt(8 / 9);
const spinLimit = .998;
function spinAt(energy: number) {
  const radiusRg = 2 / (3 * (1 - energy * energy));
  return Math.sqrt(radiusRg) * (4 - Math.sqrt(3 * radiusRg - 2)) / 3;
}
function limitingEnergy() {
  let low = Math.sqrt(1 / 3), high = initialEnergy;
  while (high - low > Number.EPSILON) {
    const mid = (low + high) / 2;
    if (spinAt(mid) > spinLimit) low = mid;
    else high = mid;
  }
  return high;
}
const leastEnergy = limitingEnergy();

// source: cloud/disc-volume-4 states at their recorded Eddington ratios.
export const discStateOf = (ratio: number): DiscState =>
  ratio >= DISCS.thick.eddington ? 'thick' : ratio >= DISCS.opaque.eddington ? 'opaque' : 'thin';

export function feedingAt(cosmicGyr: number, massSun: number, eddington: number, extinctionMag: number, fluence: number): Feeding {
  const energy = Math.max(leastEnergy, (1 + initialEnergy) * exp(-fluence) - 1);
  const spin = fluence > 0 ? spinAt(energy) : 0;
  const luminosityW = massSun * EDDINGTON_W_PER_MSUN * eddington;
  const inflowKgS = luminosityW / ((1 - energy) * restEnergyPerKg);
  // source: Blandford & Znajek 1977 split monopole estimate, field pressure equal to spherical ram pressure, field lines at half the horizon frequency.
  const jetPowerW = inflowKgS * restEnergyPerKg * spin ** 2 / 12;
  // source: compact/agn.py dust_radius, effective covering from V attenuation. Single scattering L_abs/c drives gas at the escape speed at sublimation.
  const torusCover = 1 - exp(-extinctionMag * log(10) / 2.5);
  const dustRadiusM = .4 * parsecM * Math.sqrt(luminosityW / 1e38);
  const windSpeedMS = dustRadiusM > 0 ? lightSpeedMS * Math.sqrt(2 * gravityRadius(massSun * solarMassKg) / dustRadiusM) : 0;
  const windKgS = windSpeedMS > 0 ? luminosityW * torusCover / (lightSpeedMS * windSpeedMS) : 0;
  return { cosmicGyr, massSun, eddington, spin, discState: discStateOf(eddington), luminosityW, inflowKgS, jetPowerW,
    torusCover, dustRadiusM, windKgS, windSpeedMS };
}

export function exposureOf(previous: Feeding, cosmicGyr: number, eddington: number) {
  return durationS(previous.cosmicGyr, cosmicGyr) * (previous.eddington + eddington) / (2 * eddingtonTimeS);
}
