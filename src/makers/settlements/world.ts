import { childOf, draw } from '../../core/chain';
import { buildOrbitalNets, type NeighbourBody, type OrbitalCivilisationNets } from './orbit-nets';
import {
  deriveWorldPeople,
  evaluateCivilisationAt,
  type CivilisationSnapshot,
  type PeoplePresenceConfig,
  type PeopleWorldOverrides,
  type WorldCauses,
  type WorldPeopleRecord,
} from './people';
import { buildRegionRoutes, type RouteNetwork, type WayFinder } from './routes';
import { planRegionSettlements, type RegionSettlements, type SettlementSite } from './sites';
import { buildRegionGrid, type RegionGrid, type SurfaceQuery } from './terrain';
import { buildTownAt, type TownPlan } from './town';
import {
  clampUnit,
  type Metres,
  type Moment,
  type PopulationCount,
  type Ratio,
  type UnitDir3,
  type Watts,
} from './units';

export interface WorldRegionPatch {
  readonly index: number;
  readonly regionAddress: string;
  readonly regionSeed: number;
  readonly centreDir: UnitDir3;
  readonly angularRadiusRad: number;
  readonly grid: RegionGrid;
  readonly settlements: RegionSettlements;
  readonly routes: RouteNetwork;
  readonly nightLightPowerW: Watts;
  readonly smokeFluxKgS: number;
}

export interface WorldCivilisation {
  readonly causes: WorldCauses;
  readonly record: WorldPeopleRecord;
  readonly snapshot: CivilisationSnapshot;
  readonly regions: readonly WorldRegionPatch[];
  readonly orbital: OrbitalCivilisationNets;
  readonly totalWorldPopulationCount: PopulationCount;
  readonly totalWorldFoodCapacityHeads: PopulationCount;
  readonly totalNightLightPowerW: Watts;
  readonly totalSmokeFluxKgS: number;
}

export interface WorldBuildOptions {
  readonly regionCount?: number;
  readonly gridSize?: number;
  readonly halfExtentM?: Metres;
  readonly maxSitesPerRegion?: number;
  readonly surfaceFactory: (regionSeed: number, centreDir: UnitDir3, causes: WorldCauses) => SurfaceQuery;
  readonly neighbours?: readonly NeighbourBody[];
  readonly waysFactory?: (centreDir: UnitDir3, radiusM: Metres) => WayFinder;
}

function fibonacciSphereDir(index: number, count: number, seed: number): UnitDir3 {
  // source: Fibonacci spherical lattice with seeded azimuth phase.
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const z = 1 - ((2 * index + 1) / count) * 1.45;
  const clampedZ = Math.max(-0.82, Math.min(0.82, z));
  const r = Math.sqrt(Math.max(0, 1 - clampedZ * clampedZ));
  const theta = index * goldenAngle + draw(seed, 'world.region.phase') * 2 * Math.PI;
  return [r * Math.cos(theta), r * Math.sin(theta), clampedZ];
}

export function buildWorldCivilisation(
  causes: WorldCauses,
  config: PeoplePresenceConfig,
  currentMoment: Moment,
  overrides: PeopleWorldOverrides | undefined,
  options: WorldBuildOptions,
): WorldCivilisation | null {
  const record = deriveWorldPeople(causes, config, overrides);
  if (!record) return null;

  const snapshot = evaluateCivilisationAt(record, currentMoment, overrides);
  const regionCount = Math.max(1, options.regionCount ?? 6);
  const gridSize = options.gridSize ?? 64;
  const halfExtentM = options.halfExtentM ?? 9600;
  const maxSitesPerRegion = options.maxSitesPerRegion ?? 10;

  const regionWeights: number[] = [];
  const regionDirs: UnitDir3[] = [];
  const regionSeeds: number[] = [];

  for (let i = 0; i < regionCount; i++) {
    const regionSeed = childOf(record.peopleSeed, 'land', i);
    const dir = fibonacciSphereDir(i, regionCount, record.peopleSeed);
    const latFactor = Math.max(0.25, 1 - Math.abs(dir[2]) * 0.65);
    const weight = latFactor * (0.65 + 0.7 * draw(regionSeed, 'world.region.weight'));
    regionSeeds.push(regionSeed);
    regionDirs.push(dir);
    regionWeights.push(weight);
  }
  const weightSum = regionWeights.reduce((acc, w) => acc + w, 0) || 1;

  const regions: WorldRegionPatch[] = [];
  let totalWorldPopulationCount = 0;
  let totalWorldFoodCapacityHeads = 0;
  const orbital = buildOrbitalNets(causes, record, snapshot, currentMoment, options.neighbours);

  const rawGrids: RegionGrid[] = [];
  const rawSettlements: RegionSettlements[] = [];
  const rawRoutes: RouteNetwork[] = [];

  for (let i = 0; i < regionCount; i++) {
    const regionSeed = regionSeeds[i]!;
    const dir = regionDirs[i]!;
    const regionAddress = `${causes.bodyAddress}/region/${i}`;
    const surface = options.surfaceFactory(regionSeed, dir, causes);
    const grid = buildRegionGrid(surface, regionSeed, { size: gridSize, halfExtentM });
    const targetRegionPopulation = Math.round((snapshot.populationCount * regionWeights[i]!) / weightSum);
    const settlements = planRegionSettlements(grid, record, snapshot, regionAddress, regionSeed, {
      maxSites: maxSitesPerRegion,
      targetRegionPopulation,
    });
    const routes = buildRegionRoutes(grid, settlements, snapshot, options.waysFactory?.(dir, causes.radiusM));
    rawGrids.push(grid);
    rawSettlements.push(settlements);
    rawRoutes.push(routes);
    totalWorldPopulationCount += settlements.totalPopulationCount;
    totalWorldFoodCapacityHeads += settlements.totalFoodCapacityHeads;
  }

  const totalUrbanWorld = rawSettlements.reduce((s, r) => s + r.totalUrbanPopulationCount, 0) || 1;
  const totalPopDenom = Math.max(1, totalWorldPopulationCount);
  let totalNightLightPowerW = 0;
  let totalSmokeFluxKgS = 0;

  for (let i = 0; i < regionCount; i++) {
    const settlements = rawSettlements[i]!;
    const urbanShareOfWorld = settlements.totalUrbanPopulationCount / totalUrbanWorld;
    const popShareOfWorld = settlements.totalPopulationCount / totalPopDenom;
    const nightLightPowerW = orbital.emissions.nightLightPowerW * urbanShareOfWorld;
    const smokeFluxKgS = orbital.emissions.smokeFluxKgS * popShareOfWorld;
    totalNightLightPowerW += nightLightPowerW;
    totalSmokeFluxKgS += smokeFluxKgS;

    regions.push({
      index: i,
      regionAddress: settlements.regionAddress,
      regionSeed: settlements.regionSeed,
      centreDir: regionDirs[i]!,
      angularRadiusRad: Math.min(0.45, Math.max(0.08, (halfExtentM * 2.5) / Math.max(1e5, causes.radiusM))),
      grid: rawGrids[i]!,
      settlements,
      routes: rawRoutes[i]!,
      nightLightPowerW,
      smokeFluxKgS,
    });
  }

  return {
    causes,
    record,
    snapshot,
    regions,
    orbital,
    totalWorldPopulationCount,
    totalWorldFoodCapacityHeads,
    totalNightLightPowerW,
    totalSmokeFluxKgS,
  };
}

export function findSettlementByAddress(
  world: WorldCivilisation,
  address: string,
): { readonly region: WorldRegionPatch; readonly site: SettlementSite } | null {
  for (const region of world.regions) {
    for (const site of region.settlements.sites) {
      if (site.address === address) return { region, site };
    }
  }
  return null;
}

export function buildTownByAddress(
  world: WorldCivilisation,
  address: string,
): TownPlan | null {
  const found = findSettlementByAddress(world, address);
  if (!found) return null;
  return buildTownAt(found.site, found.region.grid, world.record, world.snapshot, world.snapshot.moment);
}

export function tangentBasisAt(dir: UnitDir3): { readonly east: UnitDir3; readonly north: UnitDir3 } {
  const up: UnitDir3 = Math.abs(dir[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const ex = up[1] * dir[2] - up[2] * dir[1];
  const ey = up[2] * dir[0] - up[0] * dir[2];
  const ez = up[0] * dir[1] - up[1] * dir[0];
  const eLen = Math.hypot(ex, ey, ez) || 1;
  const east: UnitDir3 = [ex / eLen, ey / eLen, ez / eLen];
  const nx = dir[1] * east[2] - dir[2] * east[1];
  const ny = dir[2] * east[0] - dir[0] * east[2];
  const nz = dir[0] * east[1] - dir[1] * east[0];
  const nLen = Math.hypot(nx, ny, nz) || 1;
  return { east, north: [nx / nLen, ny / nLen, nz / nLen] };
}

export function localToSphereDir(
  centreDir: UnitDir3,
  eastM: Metres,
  northM: Metres,
  radiusM: Metres,
): UnitDir3 {
  const { east, north } = tangentBasisAt(centreDir);
  const scale = 1 / Math.max(1e4, radiusM);
  const x = centreDir[0] + (east[0] * eastM + north[0] * northM) * scale;
  const y = centreDir[1] + (east[1] * eastM + north[1] * northM) * scale;
  const z = centreDir[2] + (east[2] * eastM + north[2] * northM) * scale;
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
}

export function sphereDirToLocal(
  centreDir: UnitDir3,
  dir: UnitDir3,
  radiusM: Metres,
): readonly [eastM: Metres, northM: Metres, cosAngle: Ratio] {
  const cosAngle = clampUnit((dir[0] * centreDir[0] + dir[1] * centreDir[1] + dir[2] * centreDir[2] + 1) * 0.5) * 2 - 1;
  const { east, north } = tangentBasisAt(centreDir);
  const dx = dir[0] - centreDir[0];
  const dy = dir[1] - centreDir[1];
  const dz = dir[2] - centreDir[2];
  const eastM = (dx * east[0] + dy * east[1] + dz * east[2]) * radiusM;
  const northM = (dx * north[0] + dy * north[1] + dz * north[2]) * radiusM;
  return [eastM, northM, cosAngle];
}
