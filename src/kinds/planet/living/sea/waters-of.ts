import type { V3 } from '../../../../core/light/sunlight';
import type { WatersWorld } from '../../../../makers/waters/face';
import type { StarSystem } from '../../../../universe/systems/record';
import { FINE } from '../../maps/ground';
import { broadGroundM } from '../ground/broad';
import { plateNode } from '../ground/crust';
import { A, N, lapse, readAt, type Globe } from '../globe';
import type { Planet } from '../record';

const BOUNDARY_KINDS = ['none', 'parting', 'meeting', 'sliding'] as const;

export interface KnownWorld {
  readonly planet: Planet;
  readonly globe: Globe;
  readonly radiusM: number;
  readonly heights?: Float32Array;
  readonly system?: StarSystem;
  readonly bodyId?: string;
}

export function watersWorldOf({ planet: p, globe: g, radiusM, heights, system, bodyId }: KnownWorld): WatersWorld {
  const bedHeightM = heights ? (d: V3) => readAt(heights, FINE, d) : (d: V3) => broadGroundM(p, g, d);
  const { crust, basins } = g;
  return {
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
    bedHeightM,
    climateAt: (d: V3) => ({
      warmthK: readAt(g.warmth, A, d),
      windEastMS: readAt(g.east, A, d),
      windNorthMS: readAt(g.north, A, d),
      rainMYr: readAt(g.rain, A, d),
      currentWarmingK: readAt(g.flows, A, d),
      inlandShare: readAt(g.inland, A, d),
    }),
    rivers: g.rivers,
    lakes: g.lakes,
    spatialIndex: g.start.length > 1 ? { cellsAcross: Math.round(Math.sqrt((g.start.length - 1) / 6)), start: g.start, list: g.list } : undefined,
    closedBasinAt: basins ? (d: V3) => {
      const id = basins.at[plateNode(N, d)] ?? 0;
      return id > 0 ? { closed: true, levelM: basins.level[id]!, salty: !!basins.salt[id] } : undefined;
    } : undefined,
    crustAt: crust ? (d: V3) => ({
      heatWm2: readAt(crust.heat, crust.n, d),
      boundaryKind: BOUNDARY_KINDS[crust.edge[plateNode(crust.n, d)] ?? 0] ?? 'none',
      boundaryDistanceKm: readAt(crust.edgeKm, crust.n, d),
      boundarySpeedMmYr: readAt(crust.speed, crust.n, d),
    }) : undefined,
  };
}
