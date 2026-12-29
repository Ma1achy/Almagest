import type { WorldCauses } from '../../makers/settlements/people';
import { AU, EARTH_KG, EARTH_M, gravity, luminosity, starsUnder, worldSeed, type Body, type StarSystem } from '../../universe/systems/record';
import { growthShare } from './world-ground';

const EARTH_LAND_M2 = 1.49e14, EARTH_AGE_GYR = 4.567;
// source: Rogner 1997, 4.2e22 J of coal, oil and gas that can be dug; NEA & IAEA 2022, 7.9e9 kg of uranium
const EARTH_FUEL_J = 4.2e22, EARTH_URANIUM_KG = 7.9e9;
// source: Davies & Davies 2010, 0.087 W/m2; its fall with age after Turcotte & Schubert 2014, half in 2.5 Gyr
const EARTH_HEAT_WM2 = 0.087, HEAT_HALVES_GYR = 2.5;
// source: Weisskopf 1975, rock carries heights as 1/g; mean height of Earth's land 840 m
const EARTH_RELIEF_M = 840;
// source: OURS on the scale where Earth has 0.6
const EARTH_ORE = 0.6, SMALL_KG = 1e22;

export interface GroundTold { readonly waterShare: number; readonly oxygenFraction: number; readonly rainMYr: number; readonly plants: boolean; readonly woods: boolean }

export function causesOfBody(system: StarSystem, body: Body, address: string, universeSeed: number, told: GroundTold): WorldCauses | null {
  if (body.kind !== 'planet' && body.kind !== 'moon' || body.make !== 'rock' && body.make !== 'sea' && body.make !== 'ice') return null;
  const host = body.kind === 'moon' ? system.bodies.find(b => b.id === body.about) : body, suns = host?.about ? starsUnder(system, host.about) : [];
  if (!host?.orbit || !suns.length) return null;
  const { waterShare, oxygenFraction, rainMYr, plants, woods } = told, grows = growthShare(body.warmth, rainMYr) / 2, metals = Math.pow(10, system.spec.metals), area = 4 * Math.PI * body.radius * body.radius, landM2 = area * (1 - waterShare), g = gravity(body);
  const others = system.bodies.filter(b => b !== body && (b.kind === 'planet' || b.kind === 'moon' || b.kind === 'dwarf'));
  return {
    universeSeed, bodyAddress: address, worldSeed: worldSeed(system, body), radiusM: body.radius, gravityMs2: g, temperatureK: body.warmth, pressurePa: body.air, waterShare, rainMYr, oxygenFraction,
    starLuminosityW: suns.reduce((sum, s) => sum + luminosity(s), 0), orbitRadiusM: host.orbit.a || AU, systemAgeGyr: system.spec.age, oreRichness: Math.min(1, EARTH_ORE * metals), woodShare: woods ? grows : 0,
    arableShare: plants ? grows : 0,
    gives: {
      fossilFuelJ: woods ? EARTH_FUEL_J * landM2 / EARTH_LAND_M2 : 0,
      uraniumKg: EARTH_URANIUM_KG * metals * landM2 / EARTH_LAND_M2,
      heatFlowWm2: EARTH_HEAT_WM2 * (body.mass / EARTH_KG) / (body.radius / EARTH_M) ** 2 * Math.pow(2, (EARTH_AGE_GYR - system.spec.age) / HEAT_HALVES_GYR),
      reliefM: EARTH_RELIEF_M * 9.81 / g,
      neighbours: others.length + system.belts.length,
      feedstockKg: system.belts.reduce((sum, b) => sum + b.mass, 0) + others.reduce((sum, b) => sum + (b.mass < SMALL_KG ? b.mass : 0), 0),
    },
  };
}
