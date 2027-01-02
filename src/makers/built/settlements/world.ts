import { atan2, cos, hypot, sin } from '../../../core/math/det';
import { succeeded, unhandled, type Fault, type Result } from '../../../core/result';
import { settlementPart } from './address';
import { childOf, draw } from '../../../core/random/chain';
import { buildOrbitalNets, type OrbitalCivilisationNets } from './orbit-nets';
import {
  deriveWorldPeople,
  type CivilisationSnapshot,
  type PeoplePresenceConfig,
  type PeopleWorldOverrides,
  type WorldCauses,
  type WorldPeopleRecord,
} from './people';
import { beforeFall, evaluateCivilisationAt } from './people/evaluate';
import { buildRegionRoutes, type RouteNetwork, type WayFinder } from './routes';
import { planRegionSettlements, type RegionSettlements, type SettlementSite } from './siting/sites';
import { surveyRegions, type RegionCentre, type RegionReading } from './siting/survey';
import { buildRegionGrid, finishSurvey, type RegionGrid, type SurfaceQuery } from './siting/terrain';
import { buildTownAt, type TownPlan } from './town';
import {
  clampUnit,
  type Metres,
  type Moment,
  type PopulationCount,
  SQUARE_METRES_PER_HA,
  type Ratio,
  type UnitDir3,
  type Watts,
} from './units';

export interface WorldRegionPatch {
  town(site: SettlementSite): TownPlan;
  readonly index: number;
  readonly regionAddress: string;
  readonly regionSeed: number;
  readonly centreDir: UnitDir3;
  readonly angularRadiusRad: number;
  readonly grid: RegionGrid;
  readonly maxSites: number;
  readonly populationShare: Ratio;
  readonly settlements: RegionSettlements;
  readonly routes: RouteNetwork;
  readonly formerRoutes?: RouteNetwork;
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
  readonly survey?: true;
  readonly gridSize?: number;
  readonly halfExtentM?: Metres;
  readonly maxSitesPerRegion?: number;
  readonly surfaceFactory: (regionSeed: number, centreDir: UnitDir3, causes: WorldCauses) => SurfaceQuery;
  readonly waysFactory?: (centreDir: UnitDir3, radiusM: Metres) => WayFinder;
}

function fibonacciSphereDir(index: number, count: number, seed: number): UnitDir3 {
  // source: Fibonacci spherical lattice with seeded azimuth phase.
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const z = 1 - ((2 * index + 1) / count) * 1.45;
  const clampedZ = Math.max(-0.82, Math.min(0.82, z));
  const r = Math.sqrt(Math.max(0, 1 - clampedZ * clampedZ));
  const theta = index * goldenAngle + draw(seed, 'world.region.phase') * 2 * Math.PI;
  return [r * cos(theta), r * sin(theta), clampedZ];
}

function latticeRegions(peopleSeed: number, count: number): readonly RegionCentre[] {
  return Array.from({ length: count }, (_, cell) => {
    const seed = childOf(peopleSeed, 'land', cell), direction = fibonacciSphereDir(cell, count, peopleSeed);
    const latitude = Math.max(0.25, 1 - Math.abs(direction[2]) * 0.65);
    const weight = latitude * (0.65 + 0.7 * draw(seed, 'world.region.weight'));
    return { cell, seed, direction, weight };
  });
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

  return buildCivilisationFromRecord(record, currentMoment, overrides, options);
}

export function buildCivilisationFromRecord(
  record: WorldPeopleRecord,
  currentMoment: Moment,
  overrides: PeopleWorldOverrides | undefined,
  options: WorldBuildOptions,
): WorldCivilisation {
  const built = finishSurvey(readWorldCivilisation<never>(record, currentMoment, overrides, options,
    function* (seed, direction, size, halfExtentM) {
      return succeeded(buildRegionGrid(options.surfaceFactory(seed, direction, record.causes), seed, { size, halfExtentM }));
    }));
  return built.ok ? built.value : unhandled(built.error);
}

export function* readWorldCivilisation<E extends Fault>(
  record: WorldPeopleRecord,
  currentMoment: Moment,
  overrides: PeopleWorldOverrides | undefined,
  options: Omit<WorldBuildOptions, 'surfaceFactory'>,
  readGrid: RegionReading<E>,
): Generator<void, Result<WorldCivilisation, E>> {
  const { causes } = record;
  const snapshot = evaluateCivilisationAt(record, currentMoment, overrides);
  const beforeAbandonment = snapshot.elapsedYears >= record.fall.years
    ? beforeFall(record, overrides)
    : undefined;
  const regionCount = Math.max(1, options.regionCount ?? 6);
  const maxSitesPerRegion = options.maxSitesPerRegion ?? 10;
  const group = record.lineage?.evidence?.groupSize;
  const wild = record.plan.wildFoodHeadsPerHa;
  // source: PRIOR, survey the catchment needed by one founding group per core, limited to each region's share of land.
  const catchmentHa = group && wild > 0 ? Math.min(record.totalLandHa / regionCount, group * maxSitesPerRegion / wild) : undefined;
  const halfExtentM = options.halfExtentM ?? (catchmentHa ? Math.sqrt(catchmentHa * SQUARE_METRES_PER_HA) / 2 : 9600);
  const gridSize = options.gridSize ?? 64;

  const picked = options.survey
    ? yield* surveyRegions(record, regionCount, gridSize, halfExtentM, readGrid)
    : succeeded(latticeRegions(record.peopleSeed, regionCount));
  if (!picked.ok) return picked;
  const centres = picked.value;
  const weightSum = centres.reduce((total, centre) => total + centre.weight, 0);

  const regions: WorldRegionPatch[] = [];
  let totalWorldPopulationCount = 0;
  let totalWorldFoodCapacityHeads = 0;
  const orbital = buildOrbitalNets(causes, snapshot);

  const rawGrids: RegionGrid[] = [];
  const rawSettlements: RegionSettlements[] = [];
  const rawRoutes: RouteNetwork[] = [];

  for (const centre of centres) {
    const { seed: regionSeed, direction: dir, cell } = centre;
    const regionAddress = settlementPart(causes.bodyAddress, `region/${cell}`);
    const read = yield* readGrid(regionSeed, dir, gridSize, halfExtentM);
    if (!read.ok) return read;
    const grid = read.value;
    const populationShare = centre.weight / weightSum;
    const targetRegionPopulation = Math.round((snapshot.populationCount * centre.weight) / weightSum);
    const settlements = planRegionSettlements(grid, record, snapshot, regionAddress, regionSeed, {
      maxSites: maxSitesPerRegion,
      targetRegionPopulation,
      populationShare,
      beforeAbandonment,
    });
    const routes = buildRegionRoutes(grid, settlements, snapshot, options.waysFactory?.(dir, causes.radiusM));
    rawGrids.push(grid);
    rawSettlements.push(withApproaches(settlements, routes));
    rawRoutes.push(routes);
    totalWorldPopulationCount += settlements.totalPopulationCount;
    totalWorldFoodCapacityHeads += settlements.totalFoodCapacityHeads;
  }

  const totalUrbanWorld = rawSettlements.reduce((s, r) => s + r.totalUrbanPopulationCount, 0) || 1;
  const totalPopDenom = Math.max(1, totalWorldPopulationCount);
  let totalNightLightPowerW = 0;
  let totalSmokeFluxKgS = 0;

  for (let i = 0; i < centres.length; i++) {
    const settlements = rawSettlements[i]!;
    const urbanShareOfWorld = settlements.totalUrbanPopulationCount / totalUrbanWorld;
    const popShareOfWorld = settlements.totalPopulationCount / totalPopDenom;
    const nightLightPowerW = orbital.emissions.nightLightPowerW * urbanShareOfWorld;
    const smokeFluxKgS = orbital.emissions.smokeFluxKgS * popShareOfWorld;
    totalNightLightPowerW += nightLightPowerW;
    totalSmokeFluxKgS += smokeFluxKgS;

    const plans = new WeakMap<SettlementSite, TownPlan>();
    regions.push({
      town(site) {
        const known = plans.get(site);
        if (known) return known;
        const town = buildTownAt(site, this.grid, record, beforeAbandonment ?? snapshot);
        plans.set(site, town);
        return town;
      },
      index: i,
      regionAddress: settlements.regionAddress,
      regionSeed: settlements.regionSeed,
      centreDir: centres[i]!.direction,
      angularRadiusRad: atan2(Math.SQRT2 * halfExtentM, causes.radiusM),
      grid: rawGrids[i]!,
      maxSites: maxSitesPerRegion,
      populationShare: centres[i]!.weight / weightSum,
      settlements,
      routes: rawRoutes[i]!,
      nightLightPowerW,
      smokeFluxKgS,
    });
  }

  return succeeded({
    causes,
    record,
    snapshot,
    regions,
    orbital,
    totalWorldPopulationCount,
    totalWorldFoodCapacityHeads,
    totalNightLightPowerW,
    totalSmokeFluxKgS,
  });
}

export function withApproaches(settlements: RegionSettlements, network: RouteNetwork): RegionSettlements {
  const sites = settlements.sites.map(site => ({
    ...site,
    approaches: network.routes
      .filter(route => route.kind !== 'wire' && route.kind !== 'ship-lane'
        && (route.fromAddress === site.address || route.toAddress === site.address))
      .map(route => route.points),
  }));
  return { ...settlements, sites };
}

export function firstTownAddress(world: WorldCivilisation): string | undefined {
  return world.regions.find(region => region.settlements.sites.length)?.settlements.sites[0]?.address
    ?? world.regions.find(region => region.settlements.ruins.length)?.settlements.ruins[0]?.address;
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
  return found.region.town(found.site);
}

export function tangentBasisAt(dir: UnitDir3): { readonly east: UnitDir3; readonly north: UnitDir3 } {
  const up: UnitDir3 = Math.abs(dir[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const ex = up[1] * dir[2] - up[2] * dir[1];
  const ey = up[2] * dir[0] - up[0] * dir[2];
  const ez = up[0] * dir[1] - up[1] * dir[0];
  const eLen = hypot(ex, ey, ez) || 1;
  const east: UnitDir3 = [ex / eLen, ey / eLen, ez / eLen];
  const nx = dir[1] * east[2] - dir[2] * east[1];
  const ny = dir[2] * east[0] - dir[0] * east[2];
  const nz = dir[0] * east[1] - dir[1] * east[0];
  const nLen = hypot(nx, ny, nz) || 1;
  return { east, north: [nx / nLen, ny / nLen, nz / nLen] };
}

export function localToSphereDir(
  centreDir: UnitDir3,
  eastM: Metres,
  northM: Metres,
  radiusM: Metres,
  { east, north } = tangentBasisAt(centreDir),
): UnitDir3 {
  const scale = 1 / Math.max(1e4, radiusM);
  const x = centreDir[0] + (east[0] * eastM + north[0] * northM) * scale;
  const y = centreDir[1] + (east[1] * eastM + north[1] * northM) * scale;
  const z = centreDir[2] + (east[2] * eastM + north[2] * northM) * scale;
  const len = hypot(x, y, z) || 1;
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
