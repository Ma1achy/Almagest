import { WAY_FIELD_SPECS, wayBase, type WayBaseId, type WayBodyRecord, type WayParts } from '../../../built/ways/record';
import { LEAST_STEP } from '../../../../core/physics/dynamics/stride';
import { maxFlierMassForAirKg } from '../growth/mass';
import { MEDIA, type Medium } from '../media';
import type { GrownBody, WorldLimitsInput } from '../growth/types';

// source: ours: how a body meets the ground, in the parts of src/makers/built/ways/record.ts
const LAND = { gradeSlopeTan: 0.12, clawed: 1.2, bare: 0.55, grip: 0.18 }, OVER_HIP = 0.5, WADES_TO = 0.8, WADING = 2.4, DEEPEST_GILLED_M = 2000, CEILING_M = 3500, DIG_BODIES = 40;
const within = <T extends object>(name: string, part: T): T => ({ ...part, ...Object.fromEntries(Object.entries(part).flatMap(([key, value]) => {
  const range = WAY_FIELD_SPECS[`${name}.${key}`]?.range;
  return range && typeof value === 'number' ? [[key, Math.min(range[1], Math.max(range[0], value))]] : [];
})) });
const inRange = ({ body, land, water, climb, air, burrow, breath }: Grown): Grown => ({ body: within('body', body), land: within('land', land), water: within('water', water), climb: within('climb', climb), air: within('air', air), burrow: within('burrow', burrow), breath: within('breath', breath) });

type Grown = Pick<WayParts, 'body' | 'land' | 'water' | 'climb' | 'air' | 'burrow' | 'breath'>;
export function wayPartsOf({ living, joints, trunkHalfWidthM, heightM, lengthM, totalMassKg, feet, chains }: GrownBody, world: Pick<WorldLimitsInput, 'gravityMS2' | 'airDensityKgM3'>): Grown {
  const { ways } = living, has = (m: Medium): boolean => ways[m].can && ways[m].share > 0, hipM = feet.length ? Math.max(0, joints[0]!.restOffsetM[2]) : 0, clawed = feet.some(f => f.kind === 'claw'), speed = (m: Medium) => Math.max(0.01, ways[m].speedMS), effort = (m: Medium) => Math.max(1, ways[m].overBest);
  const breathes = living.breath.gills > living.breath.lungs + living.breath.skin, dives = breathes || living.breath.skin >= 1 ? DEEPEST_GILLED_M : living.holdsBreathS * speed('water') / 2;
  const wingM = chains.reduce((sum, c) => sum + (c.role === 'wing' ? c.spanM : 0), 0);
  return inRange({
    body: { widthM: 2 * trunkHalfWidthM, heightM, lengthM, massKg: totalMassKg, turnRadiusM: lengthM / 2 },
    land: { enabled: has('land'), speedMps: speed('land'), gradeSlopeTan: LAND.gradeSlopeTan, maxSlopeTan: clawed ? LAND.clawed : LAND.bare, maxStepM: OVER_HIP * hipM, minGrip: LAND.grip, ...feet.length && { leastStep: LEAST_STEP }, baseEffort: effort('land') },
    water: { canWade: feet.length > 0, wadeDepthM: WADES_TO * hipM, wadeEffort: WADING, canSwim: ways.water.can, swimMinDepthM: heightM / 2, swimMaxDepthM: ways.water.can ? dives : 0, swimSpeedMps: speed('water'), swimEffort: effort('water') },
    climb: { enabled: has('climb'), maxClimbM: has('climb') ? 40 : 0, treeCoverMin: 0.25, buildingWall: false, speedMps: speed('climb'), effort: effort('climb') },
    air: { enabled: has('air'), minClearanceM: Math.max(0.1, wingM), maxAltitudeM: CEILING_M, minAirDensityKgM3: world.airDensityKgM3 * Math.min(1, totalMassKg / Math.max(1e-9, maxFlierMassForAirKg(world.gravityMS2, world.airDensityKgM3))), speedMps: speed('air'), climbEffortPerM: 0.14, effort: effort('air') },
    burrow: { enabled: has('burrow'), maxDepthM: has('burrow') ? DIG_BODIES * lengthM : 0, minLoose: 0.3, speedMps: speed('burrow'), effort: effort('burrow') },
    breath: { medium: breathes ? 'water' : living.breath.gills + living.breath.skin >= 1 ? 'any' : 'air', minPressurePa: 0, holdSecondsS: Math.min(86400, living.holdsBreathS) },
  });
}

const LIKE: Readonly<Record<Medium, WayBaseId>> = { land: 'grazer', water: 'swimmer', climb: 'walker', air: 'flier', burrow: 'burrower' };
export function moverOfBody(body: GrownBody, world: Pick<WorldLimitsInput, 'gravityMS2' | 'airDensityKgM3'>): WayBodyRecord {
  const { ways } = body.living, most = MEDIA.reduce((a, b) => ways[b].share > ways[a].share ? b : a), { parts } = wayBase(LIKE[most]);
  return { id: body.id, name: body.speciesId, parts: { ...parts, ...wayPartsOf(body, world) } };
}
