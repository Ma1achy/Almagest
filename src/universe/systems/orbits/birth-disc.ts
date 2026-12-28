import { gasSoundMS, pressurePerDensityM2S2 } from '../../../core/physics/matter/gas-scale';
import { broken } from '../../../core/result';
import * as det from '../../../core/math/det';
import { solarPerH } from '../../time/solar';
import { atomsPerH, inventory, totalMass, type Inventory } from '../../elements';
import { AU, SUN_KG } from '../record';
import { gravityM3KgS2 as G } from '../../../core/physics/orbits/period';
import { condensation, freezeK } from './condensation';
import { fronts } from '../discs/fronts';
import { grainsAt } from '../discs/grains';

export function birthDisc(massSuns: number, ageGyr: number, elements: Inventory) {
  // source: Lynden-Bell & Pringle similarity solution for viscosity proportional to radius.
  // source: ESTIMATE, young-disc BASE (5% host, 1 Myr, 50 AU at 3 Myr)
  // Freeze the formation record at dispersal, typical disc life ~3 Myr (Haisch et al. 2001, from memory).
  const ageMyr = Math.min(3, ageGyr * 1000), spread = 1 + ageMyr;
  const hostKg = massSuns * SUN_KG, massKg = .05 * hostKg / Math.sqrt(spread), scaleAu = 50 * spread / 4;
  // source: planetChances ice edge at dispersal, Hayashi irradiated T proportional to r^-1/2,
  // contracting Hayashi track L proportional to t^-2/3, hence line radius proportional to t^-1/3.
  const waterLineAu = 2.7 * det.pow(massSuns, 1.2) * det.pow(3 / ageMyr, 1 / 3);
  // source: Johnson & Li (2012), dust settling before dispersal, [Fe/H]crit ~ -1.5 + log10(radius in AU).
  const settlingAu = det.pow10(1.5) * atomsPerH(elements, 'Fe') / solarPerH('Fe');
  return { elements, settlingAu, ageMyr, hostKg, massKg, scaleAu,
    ...fronts({ settlingAu, scaleAu }, waterLineAu), ...condensation(elements) };
}
export type BirthDisc = ReturnType<typeof birthDisc>;

export function discAt(disc: BirthDisc, radiusAu: number) {
  if (!(radiusAu > 0)) broken('Give a positive disc radius in AU', RangeError);
  const { hostKg, scaleAu, elements } = disc;
  const { grains: solid } = grainsAt(disc, radiusAu);
  const gas = inventory(e => Math.max(0, elements[e] - solid[e]));
  const temperatureK = freezeK.water * Math.sqrt(disc.waterLineAu / radiusAu);
  const surfaceKgM2 = disc.massKg * det.exp(-radiusAu / scaleAu) / (2 * Math.PI * scaleAu * radiusAu * (AU * AU));
  // source: isothermal hydrostatic disc, P0 = gas column * sound speed * orbital frequency / sqrt(2π).
  const particlesMolKg = 1000 * (gas.H / 2.016 + gas.He / 4.0026);
  const soundMs = gasSoundMS(1, pressurePerDensityM2S2(temperatureK, totalMass(gas) / particlesMolKg));
  const frequency = Math.sqrt(G * hostKg / det.whole(radiusAu * AU, 3));
  const pressurePa = surfaceKgM2 * totalMass(gas) * soundMs * frequency / Math.sqrt(2 * Math.PI);
  return { surfaceKgM2, temperatureK, pressurePa, solid, gas };
}
