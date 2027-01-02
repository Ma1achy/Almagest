import { growthShare } from '../world/ground';
import { EARTH_KG, EARTH_M, gravity, looseMassKg, luminosity, starsUnder, worldSeed, type Body, type StarSystem } from '../../../../universe/systems/record';
import type { WorldCauses } from '../../../../makers/built/settlements/people';

interface GroundTold {
  readonly waterShare: number;
  readonly oxygenFraction: number;
  readonly rainMYr: number;
  readonly woodShare: number;
  readonly arableShare: number;
  readonly oreRichness: number;
  readonly resources: Pick<NonNullable<WorldCauses['gives']>, 'fossilFuelJ' | 'uraniumKg' | 'reliefM'>;
}

export function causesFromReadings(system: StarSystem, body: Body, bodyAddress: string, universeSeed: number,
  systemAgeGyr: number, heatFlowWm2: number, habitat: GroundTold, land?: WorldCauses['land']): WorldCauses | null {
  if (body.kind !== 'planet' && body.kind !== 'moon') return null;
  const primary = body.kind === 'moon' ? system.bodies.find(other => other.id === body.about) : body;
  if (!primary?.about || !primary.orbit) return null;
  const suns = starsUnder(system, primary.about);
  if (!suns.length) return null;
  const { waterShare, oxygenFraction, rainMYr, woodShare, arableShare, oreRichness, resources } = habitat;
  return {
    universeSeed, bodyAddress, worldSeed: worldSeed(system, body), radiusM: body.radius, ...land?.datum && { land: { datum: land.datum } },
    gravityMs2: gravity(body), temperatureK: body.warmth, pressurePa: body.air, waterShare, rainMYr, oxygenFraction,
    starLuminosityW: suns.reduce((sum, star) => sum + luminosity(star), 0),
    orbitRadiusM: primary.orbit.a, systemAgeGyr, oreRichness, woodShare, arableShare,
    gives: {
      ...resources, heatFlowWm2,
      neighbours: system.bodies.filter(other => other !== body && (other.kind === 'planet' || other.kind === 'moon' || other.kind === 'dwarf')).length + system.belts.length,
      feedstockKg: looseMassKg(system, body),
    },
  };
}

export function causesOfBody(system: StarSystem, body: Body, address: string, universeSeed: number,
  { waterShare, oxygenFraction, rainMYr, plants, woods }: {
    readonly waterShare: number; readonly oxygenFraction: number; readonly rainMYr: number;
    readonly plants: boolean; readonly woods: boolean;
  }): WorldCauses | null {
  if (body.make !== 'rock' && body.make !== 'sea' && body.make !== 'ice') return null;
  const landM2 = 4 * Math.PI * body.radius * body.radius * (1 - waterShare);
  const metals = 10 ** system.spec.metals;
  const grows = growthShare(body.warmth, rainMYr) / 2;
  // source: Davies & Davies 2010, 0.087 W/m²; Turcotte & Schubert 2014, half in 2.5 Gyr
  const heatFlowWm2 = 0.087 * (body.mass / EARTH_KG) / (body.radius / EARTH_M) ** 2 * 2 ** ((4.567 - system.spec.age) / 2.5);
  return causesFromReadings(system, body, address, universeSeed, system.spec.age, heatFlowWm2, {
    waterShare, oxygenFraction, rainMYr, woodShare: woods ? grows : 0, arableShare: plants ? grows : 0,
    oreRichness: Math.min(1, 0.6 * metals),
    resources: {
      // source: Rogner 1997 and NEA & IAEA 2022, Earth's recoverable fossil energy and uranium
      fossilFuelJ: woods ? 4.2e22 * landM2 / 1.49e14 : 0,
      uraniumKg: 7.9e9 * metals * landM2 / 1.49e14,
      // source: Weisskopf 1975, relief varies as 1/g; mean Earth land elevation 840 m
      reliefM: 840 * 9.81 / gravity(body),
    },
  });
}
