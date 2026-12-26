import { solarPerH } from '../solar';
import { atomsPerH, inventory, totalMass, type Inventory } from '../elements';
import { AU, G, SUN_KG } from './record';
import { condensation, freezeK } from './condensation';

export function birthDisc(massSuns: number, ageGyr: number, elements: Inventory) {
  // source: Lynden-Bell & Pringle similarity solution for viscosity proportional to radius.
  // Model priors: initial disc 5% of host, viscous time 1 Myr, scale 50 AU at 3 Myr (young-disc BASE).
  // Freeze the formation record at dispersal, typical disc life ~3 Myr (Haisch et al. 2001, from memory).
  const ageMyr = Math.min(3, ageGyr * 1000), spread = 1 + ageMyr;
  const hostKg = massSuns * SUN_KG, massKg = .05 * hostKg / Math.sqrt(spread), scaleAu = 50 * spread / 4;
  // source: planetChances ice edge at dispersal, Hayashi irradiated T proportional to r^-1/2,
  // contracting Hayashi track L proportional to t^-2/3, hence line radius proportional to t^-1/3.
  const waterLineAu = 2.7 * massSuns ** 1.2 * (3 / ageMyr) ** (1 / 3);
  const line = (kelvin: number) => waterLineAu * (freezeK.water / kelvin) ** 2;
  // source: Johnson & Li (2012), dust settling before dispersal, [Fe/H]crit ~ -1.5 + log10(radius in AU).
  const settlingAu = 10 ** 1.5 * atomsPerH(elements, 'Fe') / solarPerH('Fe');
  return { elements, settlingAu, ageMyr, hostKg, massKg, scaleAu, rockLineAu: line(freezeK.rock), waterLineAu,
    coLineAu: line(freezeK.co), ...condensation(elements) };
}
export type BirthDisc = ReturnType<typeof birthDisc>;

export function discAt(disc: BirthDisc, radiusAu: number) {
  if (!(radiusAu > 0)) throw new RangeError('Give a positive disc radius in AU');
  const { hostKg, scaleAu, elements, rock, water, co } = disc;
  const solid = inventory(e => (radiusAu >= disc.rockLineAu ? rock[e] : 0)
    + (radiusAu >= disc.waterLineAu ? water[e] : 0) + (radiusAu >= disc.coLineAu ? co[e] : 0));
  const gas = inventory(e => Math.max(0, elements[e] - solid[e]));
  const temperatureK = freezeK.water * Math.sqrt(disc.waterLineAu / radiusAu);
  const surfaceKgM2 = disc.massKg * Math.exp(-radiusAu / scaleAu) / (2 * Math.PI * scaleAu * radiusAu * AU ** 2);
  // source: isothermal hydrostatic disc, P0 = gas column * sound speed * orbital frequency / sqrt(2π).
  // Ideal gas constant (SI), molecular hydrogen and atomic helium dominate particle count.
  const particlesMolKg = 1000 * (gas.H / 2.016 + gas.He / 4.0026);
  const soundMs = Math.sqrt(8.314462618 * temperatureK * particlesMolKg / totalMass(gas));
  const frequency = Math.sqrt(G * hostKg / (radiusAu * AU) ** 3);
  const pressurePa = surfaceKgM2 * totalMass(gas) * soundMs * frequency / Math.sqrt(2 * Math.PI);
  return { surfaceKgM2, temperatureK, pressurePa, solid, gas };
}
