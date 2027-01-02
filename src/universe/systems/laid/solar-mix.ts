import { elements as ELEMENTS, emptyInventory, inventory, totalMass } from '../../elements';
import { solar } from '../../time/solar';
import { airMass, columnSharePerPa } from '../air/atmosphere';
import { differentiate, type PlanetMix } from '../air/layers';
import { condensation, waterHydrogen } from '../orbits/condensation';
import { splitRock } from '../orbits/partition';
import { AU, EARTH_KG, EARTH_M, bodyOf, type Body, type StarSystem } from '../record';
import { SOLAR_AIRS } from './airs';
import { SOLAR_COMPOSITION } from './solar-composition';

const condensed = condensation(solar);
const refractory = inventory(e => e === 'Fe' ? 0 : condensed.rock[e] + condensed.sulphide[e] + condensed.soot[e]);
const refractoryMass = totalMass(refractory);

// source: ESTIMATE, at fixed bulk iron, water and envelope masses, the unmeasured refractory ratios follow the shared solar condensation model.
export function solarMix(system: StarSystem, body: Body, shares: typeof SOLAR_COMPOSITION[keyof typeof SOLAR_COMPOSITION]): PlanetMix {
  const { ironShare: iron, waterShare: water, gasShare: gas } = shares;
  const air = SOLAR_AIRS[body.id];
  const gases = air?.gases ?? {};
  const atmosphereMass = air ? airMass(gases) : emptyInventory();
  const envelope = inventory(e => gas * atmosphereMass[e]);
  const column = gas ? 0 : body.air * columnSharePerPa(body);
  const condensedShare = (1 - gas) - column;
  const rock = 1 - iron - water;
  const mantle = inventory(e => condensedShare * (e === 'Fe' ? iron : rock * refractory[e] / refractoryMass));
  const cold = { ...emptyInventory(), co: 0 };
  const { core, crust, released } = splitRock(mantle, emptyInventory(), cold, 1, water, body.mass / EARTH_KG, body.radius / EARTH_M, body.warmth);

  mantle.H += condensedShare * water * waterHydrogen;
  mantle.O += condensedShare * water * (1 - waterHydrogen);
  for (const e of ELEMENTS) mantle[e] += released[e] + column * atmosphereMass[e];
  const elements = inventory(e => core[e] + mantle[e] + crust[e] + envelope[e]);
  const sort = body.make === 'giant' || body.make === 'neptune' ? 'giant' : body.make === 'ice' ? 'icy' : 'rocky';
  const host = body.about && bodyOf(system, body.about);
  const formedAu = ((host && host.orbit?.a) || body.orbit!.a) / AU;
  return differentiate(body, {
    sort, small: sort === 'rocky', formedAu, delivered: 0, iron, water, co: 0, rock, gas, lost: 0,
    elements, lostPerKg: emptyInventory(), gatheredPerKg: elements, core, mantle, crust, envelope,
  }, system.spec.age, { gases });
}
