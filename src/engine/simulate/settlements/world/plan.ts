import { occupiedRegion, surveyedRegion } from '../../../../makers/built/settlements/siting/abandonment';
import { nextTurn } from '../../../../core/workers/turn';
import { BoundedMap } from '../../../../core/memory/cache';
import { PATCH_M } from '../../../../makers/life/biospheres';
import { angle } from '../../../../core/math/vec';
import { failed, succeeded } from '../../../../core/result';
import type { WorldPeopleRecord } from '../../../../makers/built/settlements/people';
import { surveyQuay } from '../../../../makers/built/settlements/town/quay';
import type { Waters } from '../../../../makers/land/waters/gives';
import type { SettlementSite } from '../../../../makers/built/settlements/siting/sites';
import { finishSurvey, readRegionGrid, type RegionGrid } from '../../../../makers/built/settlements/siting/terrain';
import { localToSphereDir, readWorldCivilisation, type WorldCivilisation } from '../../../../makers/built/settlements/world';
import type { Moment } from '../../../../universe/time/clock';
import type { Answer, AnswerFault, PlaceAsked, Spot, Take } from '../../../../universe/address/faces';
import { atPlace } from '../../../run/fields/addressed';

export function worldPlans(take: Take) {
  const surveys = new BoundedMap<string, Map<string, RegionGrid>>(2);
  return async (groundAt: PlaceAsked, moment: Moment, people: WorldPeopleRecord) => {
    const changes = await atPlace(take, 'changes', groundAt);
    if (!changes.ok) return changes;
    const key = `${groundAt.address}@${groundAt.moment}/${changes.value.version}`;
    const grids = surveys.getOrMake(key, () => new Map());
    return worldPlan(take, grids, groundAt, moment, people);
  };
}

interface WorldSurvey {
  now(): Answer<WorldCivilisation>;
  inRows(): Promise<Answer<WorldCivilisation>>;
}

async function worldPlan(take: Take, grids: Map<string, RegionGrid>, groundAt: PlaceAsked, moment: Moment, people: WorldPeopleRecord): Promise<Answer<WorldSurvey>> {
  const ground = await atPlace(take, 'ground', groundAt);
  if (!ground.ok) return ground;
  const water = await atPlace(take, 'waters', groundAt);
  if (!water.ok) return water;
  const climate = await atPlace(take, 'climate', groundAt);
  if (!climate.ok) return climate;
  const minerals = await atPlace(take, 'minerals', groundAt);
  if (!minerals.ok) return minerals;
  const life = await atPlace(take, 'life', groundAt);
  if (!life.ok) return life;
  const { radiusM } = ground.value;
  const terrain = readWorldCivilisation<AnswerFault>(people, moment, undefined, { survey: true, gridSize: 32 },
    function* (seed, centre, size, halfExtentM) {
      const key = [seed, ...centre, size, halfExtentM].join('/');
      const kept = grids.get(key);
      if (kept) return succeeded(kept);
      const woods = new Map<string, number>();
      const grid = yield* readRegionGrid<AnswerFault>((eastM, northM, cellM) => {
        const direction = localToSphereDir(centre, eastM, northM, radiusM);
        const spot: Spot = { direction: [...direction], cellM };
        const height = ground.value.reliefAt ? ground.value.reliefAt(spot) : ground.value.at(spot);
        if (!height.ok) return height;
        const elevationM = typeof height.value === 'number' ? height.value : height.value.reliefM;
        const wet = water.value.accessAt ? water.value.accessAt(spot) : water.value.at(spot);
        if (!wet.ok) return wet;
        const sample = wet.value;
        const sea = sample.bodyKind === 'sea';
        const fresh = 'fresh' in sample ? sample.fresh : sample.surfacePresent && sample.liquid === 'water' && !sea;
        const below = sample.bodyKind === 'ground-water';
        const wellDepthM = below && fresh && 'waterTableDepthM' in sample ? sample.waterTableDepthM : undefined;
        const warm = climate.value.at({ ...spot, heightM: elevationM });
        if (!warm.ok) return warm;
        const rock = sea ? undefined : minerals.value.at(spot);
        if (rock && !rock.ok) return rock;
        const patchM = Math.max(PATCH_M, cellM);
        const east = Math.round(eastM / patchM), north = Math.round(northM / patchM);
        const patch = east + '/' + north;
        let wood = sea ? 0 : woods.get(patch);
        if (wood === undefined) {
          const centreDir = localToSphereDir(centre, east * patchM, north * patchM, radiusM);
          const coverSpot: Spot = { direction: [...centreDir], cellM: patchM };
          if (life.value.cover) {
            const cover = life.value.cover(coverSpot);
            if (!cover.ok) return cover;
            wood = cover.value.share;
          } else {
            const web = life.value.web(coverSpot);
            if (!web.ok) return web;
            wood = web.value.cover.share;
          }
          woods.set(patch, wood);
        }
        return succeeded({
          elevationM, sea, depthM: sample.depthM, freshWater: fresh && !below, wellDepthM,
          fertility: rock ? rock.value.soil.fertility : 0, ore: rock ? rock.value.ores.gradeShare : 0, wood,
          temperatureK: warm.value.annualMeanKelvin, rainMYr: warm.value.annualRainMYr,
        });
      }, seed, { size, halfExtentM });
      if (grid.ok) grids.set(key, grid.value);
      return grid;
    });
  const rows = withQuays(terrain, water.value);
  let read: Answer<WorldCivilisation> | undefined;
  return succeeded({
    now: () => read ??= finishSurvey(rows),
    async inRows() {
      while (!read) {
        const row = rows.next();
        if (row.done) read = row.value;
        else await nextTurn();
      }
      return read;
    },
  });
}

function* withQuays(terrain: Generator<void, Answer<WorldCivilisation>>, water: Waters): Generator<void, Answer<WorldCivilisation>> {
  const surveyed = yield* terrain;
  if (!surveyed.ok) return surveyed;
  const world = surveyed.value;
  const regions = [];
  for (const region of world.regions) {
    const sites: SettlementSite[] = [];
    const { settlements } = region;
    const before = settlements.beforeAbandonment;
    for (const site of occupiedRegion(settlements).sites) {
      if (!site.isHarbour || site.camp) {
        sites.push(site);
        continue;
      }
      const quay = yield* surveyQuay(region.grid, site, (before ?? world.snapshot).movers, (point, cellM) => {
        const direction = localToSphereDir(region.centreDir, ...point, world.causes.radiusM);
        const reading = water.at({ direction: [...direction], cellM });
        if (!reading.ok) return reading;
        const { bodyKind, depthM, bedHeightM, harbour } = reading.value;
        return succeeded({ sea: bodyKind === 'sea', depthM, bedHeightM, suitable: harbour.suitable,
          highWaterM: harbour.highWaterM, tidalRangeM: harbour.tidalRangeM });
      });
      if (!quay.ok) return quay;
      sites.push(quay.value ? { ...site, quay: quay.value } : site);
    }
    regions.push({ ...region, settlements: surveyedRegion(settlements, sites) });
  }
  return succeeded({ ...world, regions });
}

export function peopleSites(spot: Spot, radiusM: number, most: number, read: Answer<WorldSurvey>): Answer<readonly SettlementSite[]> {
  const length = Math.hypot(...spot.direction);
  if (Math.abs(1 - length) > 1e-6 || !Number.isFinite(length) || !Number.isFinite(radiusM) || radiusM < 0 || !Number.isSafeInteger(most) || most < 0) {
    return failed({ kind: 'outside-law', law: 'nearby settlements', says: 'Give a unit direction, a nonnegative radius in metres and a nonnegative whole count.' });
  }
  if (!read.ok) return read;
  const world = read.value.now();
  if (!world.ok) return world;
  const { radiusM: worldRadiusM } = world.value.causes;
  const nearest = world.value.regions.flatMap(region => region.settlements.sites.flatMap(site => {
    const direction = localToSphereDir(region.centreDir, ...site.centre, worldRadiusM);
    const distanceM = angle(spot.direction, [...direction]) * worldRadiusM;
    return distanceM <= radiusM ? [{ site, distanceM }] : [];
  }));
  return succeeded(nearest.sort((a, b) => a.distanceM - b.distanceM).slice(0, most).map(hit => hit.site));
}
