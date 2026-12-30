import { buildTownByAddress, findSettlementByAddress, type WorldCivilisation } from '../../../makers/built/settlements/world';
import { starSeenFrom, type PolityScene, type StarWorlds } from '../../../makers/built/settlements/people/polities';
import { ruinOf } from '../../../makers/built/settlements/ruin';
import { LAND_USE_CODE } from '../../../makers/built/settlements/siting/sites';
import type { Moment, SpacePoint3Pc } from '../../../makers/built/settlements/units';
import type { SettlementCostReport } from '../../run/level/cost';

export type SettlementsVerbAction = 'summary' | 'sites' | 'land' | 'town' | 'routes' | 'orbit' | 'why' | 'star';

export interface SettlementsVerbRequest {
  readonly action: SettlementsVerbAction;
  readonly address?: string;
  readonly regionIndex?: number;
}

export interface StarAsk { readonly scene: PolityScene; readonly star: StarWorlds; readonly fromPc: SpacePoint3Pc; readonly moment: Moment }

export interface SettlementsVerbResponse {
  readonly ok: boolean;
  readonly action: SettlementsVerbAction;
  readonly data: unknown;
  readonly why: readonly string[];
}

export function runSettlementsVerb(
  request: SettlementsVerbRequest,
  world: WorldCivilisation | null,
  costReport?: SettlementCostReport,
  asked?: StarAsk,
): SettlementsVerbResponse {
  if (request.action === 'star') {
    if (!asked) return { ok: false, action: 'star', data: null, why: ['no star was given, or this engine cannot list its stars yet'] };
    const { answer: { status, holder, record, snapshot, waiting, ruins, cost, why }, ...seen } = starSeenFrom(asked.scene, asked.star, asked.fromPc, asked.moment);
    return { ok: true, action: 'star', why, data: {
      star: asked.star.address, status, home: holder?.polity.home.address ?? null, sinceMoment: holder?.since.toString() ?? null, waiting: waiting.length, ruins: ruins.length, cost, ...seen,
      heads: snapshot?.populationCount ?? 0, powerW: snapshot?.totalPowerW ?? 0, kardashev: snapshot?.kardashev ?? 0, energy: snapshot?.development.energy ?? null, steps: record ? Object.values(record.plan.steps) : [],
    } };
  }
  if (!world) {
    return {
      ok: true,
      action: request.action,
      data: { present: false },
      why: ['peoples are absent on this world at the current rarity and causes'],
    };
  }

  switch (request.action) {
    case 'summary':
      return {
        ok: true,
        action: 'summary',
        data: {
          bodyAddress: world.causes.bodyAddress,
          stage: world.snapshot.stage,
          alive: world.snapshot.alive,
          elapsedYears: world.snapshot.elapsedYears,
          origin: world.snapshot.origin,
          headsPlaced: world.totalWorldPopulationCount,
          headsOfTheWorld: world.snapshot.populationCount,
          notInYet: [...new Set(world.regions.flatMap(r => r.grid.unknown))],
          foodCapacityHeads: world.totalWorldFoodCapacityHeads,
          regions: world.regions.length,
          settlements: world.regions.reduce((s, r) => s + r.settlements.sites.length, 0),
          ruins: world.regions.reduce((s, r) => s + r.settlements.ruins.length, 0),
          kardashev: world.snapshot.kardashev,
          emissions: {
            nightLightPowerW: world.totalNightLightPowerW,
            smokeFluxKgS: world.totalSmokeFluxKgS,
            radioPowerW: world.orbital.emissions.radioPowerW,
          },
          cost: costReport ?? null,
        },
        why: world.snapshot.reasons,
      };

    case 'sites': {
      const region = world.regions[request.regionIndex ?? 0];
      if (!region) {
        return { ok: false, action: 'sites', data: null, why: ['region index out of bounds'] };
      }
      return {
        ok: true,
        action: 'sites',
        data: {
          regionAddress: region.regionAddress,
          totalPopulationCount: region.settlements.totalPopulationCount,
          totalFoodCapacityHeads: region.settlements.totalFoodCapacityHeads,
          sites: region.settlements.sites.map(site => ({
            address: site.address,
            rank: site.rank,
            tier: site.tier,
            populationCount: site.populationCount,
            foodCapacityHeads: site.foodCapacityHeads,
            centre: site.centre,
            suitability: site.suitability,
            why: site.why,
          })),
          ruins: region.settlements.ruins,
        },
        why: region.settlements.sites.map(s => `${s.address}: ${s.why}`),
      };
    }

    case 'land': {
      const region = world.regions[request.regionIndex ?? 0];
      if (!region) return { ok: false, action: 'land', data: null, why: ['region index out of bounds'] };
      const { grid, settlements, centreDir } = region;
      return { ok: true, action: 'land', why: [],
        data: { address: region.regionAddress, centreDir, cellM: grid.stepM, cellsAcross: grid.size, cover: LAND_USE_CODE,
          landUse: Array.from(settlements.landUseByCell) },
      };
    }

    case 'town': {
      const address = request.address ?? world.regions.find(region => region.settlements.sites.length)?.settlements.sites[0]?.address
        ?? world.regions.find(region => region.settlements.ruins.length)?.settlements.ruins[0]?.address;
      if (!address) return { ok: false, action: 'town', data: null, why: ['no settlement available'] };
      const location = findSettlementByAddress(world, address);
      const town = buildTownByAddress(world, address);
      if (!town || !location) {
        const ruin = ruinOf(world, address);
        return ruin ? { ok: true, action: 'town', data: ruin, why: [ruin.why] }
          : { ok: false, action: 'town', data: null, why: [`no settlement at address ${address}`] };
      }
      const wellDepthM = location.region.grid.wellDepthM[location.site.cellIndex]!;
      return {
        ok: true,
        action: 'town',
        data: {
          address: town.address,
          moment: String(town.queryMoment),
          stage: world.snapshot.stage,
          tier: location.site.tier,
          heads: location.site.populationCount,
          foodCapacityHeads: location.site.foodCapacityHeads,
          localFoodCapacityHeads: location.site.localFoodCapacityHeads,
          arableHa: location.site.arableHa,
          waterDistanceM: location.region.grid.distToFreshWaterM[location.site.cellIndex],
          ...Number.isFinite(wellDepthM) && { wellDepthM },
          roads: location.region.routes.routes.filter(road => road.fromAddress === address || road.toAddress === address),
          missingRoads: location.region.routes.missing.filter(road => road.fromAddress === address || road.toAddress === address),
          plan: {
            regionDirection: location.region.centreDir,
            centreM: town.centre,
            camp: town.camp,
            streets: town.streets,
            squares: town.squares,
            plots: town.plots.map(({ id, use, building, workers }) => ({
              id, use, workers, building: building.id, footprintM: building.footprint, secondaryFootprintsM: building.secondaryFootprints,
            })),
          },
          townAgeYears: town.townAgeYears,
          totalResidents: town.totalResidents,
          totalFootprintM2: town.totalFootprintM2,
          streets: town.streets.length,
          squares: town.squares.length,
          hasWall: town.wall !== null,
          wallIntact: town.wall?.intactAtQuery ?? false,
          blocks: town.blocks.length,
          plots: town.plots.length,
          waterChannelPoints: town.waterChannel.points.length,
          works: town.works,
        },
        why: [location.site.why, ...town.reasons],
      };
    }

    case 'routes': {
      const region = world.regions[request.regionIndex ?? 0];
      if (!region) return { ok: false, action: 'routes', data: null, why: ['region index out of bounds'] };
      return {
        ok: true,
        action: 'routes',
        data: {
          regionAddress: region.regionAddress,
          routes: region.routes.routes.map(r => ({
            id: r.id,
            kind: r.kind,
            mover: r.mover,
            lengthM: r.lengthM,
            ...r.waySurvey && { surveyedDistanceM: r.waySurvey.totalDistanceM },
            fromAddress: r.fromAddress,
            toAddress: r.toAddress,
            why: r.why,
          })),
          works: region.routes.works,
          missing: region.routes.missing,
        },
        why: [...region.routes.routes.map(r => `${r.id}: ${r.why}`), ...new Set(region.routes.missing.map(m => `no ${m.kind}: ${m.why}`))],
      };
    }

    case 'orbit':
      return {
        ok: true,
        action: 'orbit',
        data: {
          swarm: world.orbital.swarm,
          emissions: {
            nightLightPowerW: world.orbital.emissions.nightLightPowerW,
            smokeFluxKgS: world.orbital.emissions.smokeFluxKgS,
            radioPowerW: world.orbital.emissions.radioPowerW,
            radioBandHz: world.orbital.emissions.radioBandHz,
            thermalExcessW: world.orbital.emissions.thermalExcessW,
          },
        },
        why: [world.orbital.swarm.why, 'stations are told by the verb of space works'],
      };

    case 'why': {
      if (request.address) {
        const hit = findSettlementByAddress(world, request.address);
        if (hit) {
          const town = buildTownByAddress(world, request.address);
          return {
            ok: true,
            action: 'why',
            data: { address: hit.site.address, suitability: hit.site.suitability, tier: hit.site.tier },
            why: [hit.site.why, ...(town?.reasons ?? [])],
          };
        }
      }
      return {
        ok: true,
        action: 'why',
        data: { bodyAddress: world.causes.bodyAddress, parentBases: world.record.parentBases, blendWeight: world.record.blendWeight },
        why: world.snapshot.reasons,
      };
    }
  }
}
