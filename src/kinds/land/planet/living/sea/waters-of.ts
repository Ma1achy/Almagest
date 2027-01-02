import { basinAt } from '../../../../../makers/land/planet-sites/living/net';
import { levelForCellM } from '../../../../../core/math/geometry/cube';
import type { Vector3 } from '../../../../../core/physics/light/sunlight';
import type { WatersWorld } from '../../../../../makers/land/waters/face';
import type { StarSystem } from '../../../../../universe/systems/record';
import { FINE } from '../../maps/ground';
import { broadFormM } from '../ground/broad';
import { plateNode } from '../../../../../makers/land/planet-sites/living/crust';
import { CLIMATE_SIDE, GLOBE_SIDE, routingOf, lapse, levelAt, readAt, type Charter, type Globe, rainAt } from '../../../../../makers/land/planet-sites/living/globe';
import { molar, type Planet } from '../../../../../makers/land/planet-sites/living/record';
import type { RiverRouting } from '../../../../../makers/land/waters/rivers/runoff';

const BOUNDARY_KINDS = ['none', 'parting', 'meeting', 'sliding'] as const;
const routings = new WeakMap<Globe, RiverRouting>();

function surveyedRoutes(p: Planet, radiusM: number, source: Globe): RiverRouting | undefined {
  const prior = routings.get(source);
  if (prior) return prior;
  const routing = routingOf(p, radiusM, source);
  if (routing) routings.set(source, routing);
  return routing;
}

export interface KnownWorld {
  readonly planet: Planet;
  readonly globe: Globe;
  readonly radiusM: number;
  readonly heights?: Float32Array;
  readonly system?: StarSystem;
  readonly bodyId?: string;
}

const worldWaters = (p: Planet, radiusM: number, system?: StarSystem, bodyId?: string) => ({
  seed: p.seed,
  radiusM,
  gravityMS2: p.gravity,
  ageGyr: p.age,
  dayS: Math.abs(p.day),
  tiltRad: p.tilt,
  lockedToStar: !!p.still,
  waterShare: p.water,
  warmthK: p.warmth,
  pressurePa: p.pressure,
  airMolarMassKgMol: molar(p.gases),
  gases: p.gases,
  haze: p.haze,
  hazeKind: p.hazeKind,
  saltGKg: p.solution?.saltGKg,
  pH: p.solution?.pH,
  oxygenMgKg: p.solution?.oxygenMgKg,
  imaginedLife: p.imagined !== undefined,
  crustHeatWm2: p.tectonics?.heat,
  lapseKPerM: lapse(p),
  system,
  bodyId,
});
const crustUnder = (crust: Charter['crust']): WatersWorld['crustAt'] => crust && (d => ({
  heatWm2: readAt(crust.heat, crust.n, d),
  boundaryKind: BOUNDARY_KINDS[crust.edge[plateNode(crust.n, d)] ?? 0] ?? 'none',
  boundaryDistanceKm: readAt(crust.edgeKm, crust.n, d),
  boundarySpeedMmYr: readAt(crust.speed, crust.n, d),
}));

// source: OURS, the seas of a world whose climate is not solved yet: they lie where its form has them, as warm as their latitude makes them, and no wind is known that would raise a wave
export const firstWatersWorldOf = ({ planet: p, charter, radiusM, system, bodyId }: Omit<KnownWorld, 'globe' | 'heights'> & { readonly charter: Charter }): WatersWorld => ({
  ...worldWaters(p, radiusM, system, bodyId),
  bedHeightM: (d: Vector3, cellM?: number) => broadFormM(p, charter, radiusM, d, cellM === undefined ? undefined : levelForCellM(radiusM, cellM)),
  climateAt: (d: Vector3) => ({ warmthK: levelAt(p, d), windEastMS: 0, windNorthMS: 0, rainMYr: 0, currentWarmingK: 0, inlandShare: 0 }),
  crustAt: crustUnder(charter.crust),
});

export function watersWorldOf({ planet: p, globe: g, radiusM, heights, system, bodyId }: KnownWorld): WatersWorld {
  const { crust, basins } = g;
  const closedBasinAt = basins ? (d: Vector3) => {
    const id = basinAt(basins.at, GLOBE_SIDE, d);
    return id > 0 ? { closed: true, levelM: basins.level[id]!, salty: !!basins.salt[id] } : undefined;
  } : undefined;
  const bedHeightM = (d: Vector3, cellM?: number) => {
    if (heights && !closedBasinAt?.(d)) return readAt(heights, FINE, d);
    return broadFormM(p, g, radiusM, d, cellM === undefined ? undefined : levelForCellM(radiusM, cellM), 'bed');
  };
  return {
    ...worldWaters(p, radiusM, system, bodyId),
    bedHeightM,
    climateAt: (d: Vector3) => ({
      warmthK: readAt(g.warmth, CLIMATE_SIDE, d),
      windEastMS: readAt(g.east, CLIMATE_SIDE, d),
      windNorthMS: readAt(g.north, CLIMATE_SIDE, d),
      rainMYr: rainAt(g, d),
      currentWarmingK: readAt(g.flows, CLIMATE_SIDE, d),
      inlandShare: readAt(g.inland, CLIMATE_SIDE, d),
    }),
    rivers: g.rivers,
    riverRouting: () => surveyedRoutes(p, radiusM, g),
    lakes: g.lakes,
    spatialIndex: g.start.length > 1 ? { cellsAcross: Math.round(Math.sqrt((g.start.length - 1) / 6)), start: g.start, list: g.list } : undefined,
    closedBasinAt,
    crustAt: crustUnder(crust),
  };
}
