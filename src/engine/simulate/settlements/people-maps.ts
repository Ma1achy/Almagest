import type { NumberRamp } from '../../../makers/cosmos/galaxy/obs';
import type { Change, GroundPoint } from '../../run/fields/index';
import { LAND_USE_CODE } from '../../../makers/built/settlements/siting/sites';
import { gridCellOf } from '../../../makers/built/settlements/siting/terrain';
import type { UnitDir3 } from '../../../makers/built/settlements/units';
import { localToSphereDir, sphereDirToLocal, type WorldCivilisation, type WorldRegionPatch } from '../../../makers/built/settlements/world';

export type PeopleMapScale =
  | { readonly of: 'amount'; readonly low: number; readonly high: number; readonly log?: true; readonly ramp?: NumberRamp; readonly steps?: number }
  | { readonly of: 'kinds'; readonly names: readonly string[]; readonly colours?: readonly (readonly [number, number, number])[] };

export interface PeopleMapCourse {
  readonly from: UnitDir3;
  readonly to: UnitDir3;
  readonly value: number;
}

export interface PeopleMapEdge {
  readonly from: UnitDir3;
  readonly to: UnitDir3;
  readonly kind: number;
}

export interface PeopleMapSpot {
  readonly at: UnitDir3;
  readonly kind: number;
  readonly wide?: number;
  readonly says?: string;
}

export interface PeopleWorldMap {
  readonly id: string;
  readonly name: string;
  readonly group: 'People';
  readonly unit: string;
  readonly scale: PeopleMapScale;
  read(dir: UnitDir3, at?: number): number;
  courses?(): Iterable<PeopleMapCourse>;
  readonly edges?: { readonly names: readonly string[]; all(at?: number): Iterable<PeopleMapEdge> };
  readonly spots?: { readonly names: readonly string[]; all(at?: number): Iterable<PeopleMapSpot> };
  readonly along?: { readonly of: 'age'; readonly names: readonly string[]; readonly first: number };
  says?(dir: UnitDir3, at?: number): string | undefined;
}

const ROUTE_KIND_NAMES = ['Lane', 'Road', 'Canal', 'Rail', 'Wire', 'Ship lane'] as const;
const ROUTE_KIND_INDEX: Readonly<Record<string, number>> = {
  lane: 0,
  road: 1,
  canal: 2,
  rail: 3,
  wire: 4,
  'ship-lane': 5,
};

function nearestRegionForDir(
  world: WorldCivilisation,
  dir: UnitDir3,
): { readonly region: WorldRegionPatch; readonly eastM: number; readonly northM: number } | null {
  let best: { region: WorldRegionPatch; eastM: number; northM: number; distM: number } | null = null;
  for (const region of world.regions) {
    const [eastM, northM, cosAngle] = sphereDirToLocal(region.centreDir, dir, world.causes.radiusM);
    if (cosAngle < 0) continue;
    if (Math.abs(eastM) <= region.grid.halfExtentM && Math.abs(northM) <= region.grid.halfExtentM) {
      const distM = Math.hypot(eastM, northM);
      if (!best || distM < best.distM) best = { region, eastM, northM, distM };
    }
  }
  return best;
}

export function buildPeopleWorldMaps(world: WorldCivilisation | null): readonly PeopleWorldMap[] {
  if (!world) return [];
  const radiusM = world.causes.radiusM;

  const populationMap: PeopleWorldMap = {
    id: 'people-population',
    name: 'Population density',
    group: 'People',
    unit: 'heads/km²',
    scale: { of: 'amount', low: 1, high: 5000, log: true, ramp: 'embers' },
    read(dir) {
      const hit = nearestRegionForDir(world, dir);
      if (!hit) return 0;
      const cell = gridCellOf(hit.region.grid, hit.eastM, hit.northM);
      if (hit.region.grid.isSea[cell]) return NaN;
      let density = 0;
      for (const site of hit.region.settlements.sites) {
        const d = Math.hypot(hit.eastM - site.centre[0], hit.northM - site.centre[1]);
        const sigma = Math.max(120, site.urbanRadiusM);
        const areaKm2 = (Math.PI * sigma * sigma) / 1e6;
        density += (site.populationCount / Math.max(0.05, areaKm2)) * Math.exp(-((d / sigma) ** 2));
      }
      return density;
    },
    *courses() {
      for (const region of world.regions) {
        for (const route of region.routes.routes) {
          for (let i = 1; i < route.points.length; i++) {
            yield {
              from: localToSphereDir(region.centreDir, route.points[i - 1]![0], route.points[i - 1]![1], radiusM),
              to: localToSphereDir(region.centreDir, route.points[i]![0], route.points[i]![1], radiusM),
              value: route.traffic,
            };
          }
        }
      }
    },
    spots: {
      names: ['Hamlet', 'Village', 'Market town', 'City', 'Metropolis', 'Ruins'],
      *all() {
        const tierIdx: Readonly<Record<string, number>> = {
          hamlet: 0,
          village: 1,
          'market-town': 2,
          city: 3,
          metropolis: 4,
        };
        for (const region of world.regions) {
          for (const site of region.settlements.sites) {
            yield {
              at: localToSphereDir(region.centreDir, site.centre[0], site.centre[1], radiusM),
              kind: tierIdx[site.tier] ?? 0,
              wide: site.urbanRadiusM / radiusM,
              says: `${site.tier} (${site.populationCount} heads): ${site.why}`,
            };
          }
          for (const ruin of region.settlements.ruins) {
            yield {
              at: localToSphereDir(region.centreDir, ruin.centre[0], ruin.centre[1], radiusM),
              kind: 5,
              wide: ruin.radiusM / radiusM,
              says: ruin.why,
            };
          }
        }
      },
    },
  };

  const landUseMap: PeopleWorldMap = {
    id: 'people-land-use',
    name: 'Land use',
    group: 'People',
    unit: '',
    scale: {
      of: 'kinds',
      names: ['Unsettled', 'Managed wood', 'Pasture', 'Arable fields', 'Built town', 'Ruins'],
    },
    read(dir) {
      const hit = nearestRegionForDir(world, dir);
      if (!hit) return 0;
      const cell = gridCellOf(hit.region.grid, hit.eastM, hit.northM);
      const code = hit.region.settlements.landUseByCell[cell]!;
      if (code === LAND_USE_CODE.sea) return NaN;
      return Math.max(0, code - 1);
    },
  };

  const routesMap: PeopleWorldMap = {
    id: 'people-routes',
    name: 'Transport nets',
    group: 'People',
    unit: 'traffic',
    scale: { of: 'amount', low: 0, high: 10, ramp: 'sea' },
    read(dir) {
      const hit = nearestRegionForDir(world, dir);
      if (!hit) return 0;
      let peak = 0;
      for (const route of hit.region.routes.routes) {
        for (const pt of route.points) {
          const d = Math.hypot(hit.eastM - pt[0], hit.northM - pt[1]);
          if (d < hit.region.grid.stepM * 1.5) peak = Math.max(peak, route.traffic);
        }
      }
      return peak;
    },
    edges: {
      names: ROUTE_KIND_NAMES,
      *all() {
        for (const region of world.regions) {
          for (const route of region.routes.routes) {
            const kind = ROUTE_KIND_INDEX[route.kind] ?? 0;
            for (let i = 1; i < route.points.length; i++) {
              yield {
                from: localToSphereDir(region.centreDir, route.points[i - 1]![0], route.points[i - 1]![1], radiusM),
                to: localToSphereDir(region.centreDir, route.points[i]![0], route.points[i]![1], radiusM),
                kind,
              };
            }
          }
        }
      },
    },
  };

  const nightLightsMap: PeopleWorldMap = {
    id: 'people-night-lights',
    name: 'Night lights',
    group: 'People',
    unit: 'W/km²',
    scale: { of: 'amount', low: 0, high: 5e5, ramp: 'embers' },
    read(dir) {
      const hit = nearestRegionForDir(world, dir);
      if (!hit || hit.region.nightLightPowerW <= 0) return 0;
      const urbanSum = Math.max(1, hit.region.settlements.totalUrbanPopulationCount);
      let flux = 0;
      for (const site of hit.region.settlements.sites) {
        const d = Math.hypot(hit.eastM - site.centre[0], hit.northM - site.centre[1]);
        const sigma = Math.max(140, site.urbanRadiusM);
        const sitePowerW = hit.region.nightLightPowerW * (site.populationCount / urbanSum);
        const areaKm2 = (Math.PI * sigma * sigma) / 1e6;
        flux += (sitePowerW / Math.max(0.05, areaKm2)) * Math.exp(-((d / sigma) ** 2));
      }
      return flux;
    },
  };

  const smokeMap: PeopleWorldMap = {
    id: 'people-smoke',
    name: 'Smoke emissions',
    group: 'People',
    unit: 'g/s/km²',
    scale: { of: 'amount', low: 0, high: 500, ramp: 'grey' },
    read(dir) {
      const hit = nearestRegionForDir(world, dir);
      if (!hit || hit.region.smokeFluxKgS <= 0) return 0;
      const areaKm2 = (4 * hit.region.grid.halfExtentM * hit.region.grid.halfExtentM) / 1e6;
      return (hit.region.smokeFluxKgS * 1000) / Math.max(1, areaKm2);
    },
  };

  const radioMap: PeopleWorldMap = {
    id: 'people-radio',
    name: 'Radio transmissions',
    group: 'People',
    unit: 'W/km²',
    scale: { of: 'amount', low: 0.01, high: 1e4, log: true, ramp: 'violet' },
    read(dir) {
      const hit = nearestRegionForDir(world, dir);
      if (!hit || world.orbital.emissions.radioPowerW <= 0) return 0;
      const urbanSum = Math.max(1, world.totalWorldPopulationCount);
      const regionShare = hit.region.settlements.totalPopulationCount / urbanSum;
      const areaKm2 = (4 * hit.region.grid.halfExtentM * hit.region.grid.halfExtentM) / 1e6;
      return (world.orbital.emissions.radioPowerW * regionShare) / Math.max(1, areaKm2);
    },
  };

  return [populationMap, landUseMap, routesMap, nightLightsMap, smokeMap, radioMap];
}

export function makeSettlementHeightChange(world: WorldCivilisation): Change<'land.relief'> {
  return {
    id: 'settlements',
    field: 'land.relief',
    order: 40,
    value(point: GroundPoint, beforeM: number): number {
      if (point.body !== world.causes.bodyAddress) return beforeM;
      const hit = nearestRegionForDir(world, point.dir);
      if (!hit) return beforeM;
      for (const site of hit.region.settlements.sites) {
        const d = Math.hypot(hit.eastM - site.centre[0], hit.northM - site.centre[1]);
        if (d < site.urbanRadiusM * 0.6) {
          const blend = 1 - d / (site.urbanRadiusM * 0.6);
          return beforeM + (site.elevationM - beforeM) * blend * 0.35;
        }
      }
      return beforeM;
    },
  };
}
