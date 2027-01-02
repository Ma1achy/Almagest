import { nitrogen } from '../../../../universe/systems/air/sea';
import { AU, bodyOf, gravity, starsUnder, type Body, type StarSystem } from '../../../../universe/systems/record';

interface QuarryWorld {
  readonly id: string;
  readonly orbitAu: number;
  readonly massKg: number;
  readonly radiusM: number;
  readonly gravityMps2: number;
  readonly surfacePressurePa: number;
  readonly co2Share: number;
  readonly ch4Share: number;
  readonly n2Share: number;
  readonly hasLiquidWater: boolean;
  readonly magneticDipoleTesla?: number;
}

export type QuarryCandidateWorld = QuarryWorld & (
  | { readonly atmosphericCarbonKg: number; readonly molarMassGPerMol?: never }
  | { readonly atmosphericCarbonKg?: never; readonly molarMassGPerMol: number }
);

export function quarryWorlds(system: StarSystem, starId: string) {
  const worlds: QuarryCandidateWorld[] = [];
  const unrecordedAirWorlds: string[] = [];
  for (const body of system.bodies) {
    if (body.kind !== 'planet' && body.kind !== 'moon') continue;
    const primaryOrbit = body.kind === 'moon' && body.about ? bodyOf(system, body.about) : body;
    const orbit = primaryOrbit?.orbit;
    if (!orbit || !primaryOrbit.about || !starsUnder(system, primaryOrbit.about).some(star => star.id === starId)) continue;
    if (body.air > 0 && !body.mix) {
      unrecordedAirWorlds.push(body.id);
      continue;
    }
    worlds.push(quarryWorld(body, orbit.a / AU));
  }
  return { worlds, unrecordedAirWorlds };
}

function quarryWorld(body: Body, orbitAu: number): QuarryCandidateWorld {
  const air = body.mix;
  const gases = air?.gases;
  return {
    id: body.id,
    orbitAu,
    massKg: body.mass,
    radiusM: body.radius,
    gravityMps2: gravity(body),
    surfacePressurePa: body.air,
    co2Share: gases?.co2 ?? 0,
    ch4Share: gases?.ch4 ?? 0,
    n2Share: gases ? Math.max(0, nitrogen(gases)) : 0,
    atmosphericCarbonKg: air && body.air > 0 ? body.mass * air.layers.air.C : 0,
    hasLiquidWater: body.make === 'sea' && body.warmth >= 245 && body.warmth <= 340 && body.air > 5e3,
  };
}
