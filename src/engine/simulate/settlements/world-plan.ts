import { angle } from '../../../core/math/vec';
import { failed, succeeded } from '../../../core/result';
import type { WorldPeopleRecord } from '../../../makers/built/settlements/people';
import type { SettlementSite } from '../../../makers/built/settlements/siting/sites';
import { readRegionGrid } from '../../../makers/built/settlements/siting/terrain';
import { localToSphereDir, readWorldCivilisation, type WorldCivilisation } from '../../../makers/built/settlements/world';
import type { Moment } from '../../../universe/time/clock';
import type { Answer, PlaceAsked, Spot, Take } from '../../../universe/address/faces';
import { atPlace } from '../../run/fields/addressed';

export async function worldPlan(take: Take, groundAt: PlaceAsked, moment: Moment, people: WorldPeopleRecord): Promise<Answer<() => Answer<WorldCivilisation>>> {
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
  let read: Answer<WorldCivilisation> | undefined;
  return succeeded(() => read ??= readWorldCivilisation(people, moment, undefined, { survey: true },
    (seed, centre, size, halfExtentM) => readRegionGrid((eastM, northM, cellM) => {
      const direction = localToSphereDir(centre, eastM, northM, radiusM);
      const spot: Spot = { direction: [...direction], cellM };
      const height = ground.value.at(spot);
      if (!height.ok) return height;
      const wet = water.value.at(spot);
      if (!wet.ok) return wet;
      const warm = climate.value.at({ ...spot, heightM: height.value.heightM });
      if (!warm.ok) return warm;
      const rock = minerals.value.at(spot);
      if (!rock.ok) return rock;
      const web = life.value.web(spot);
      if (!web.ok) return web;
      return succeeded({
        elevationM: height.value.heightM,
        sea: wet.value.surfacePresent && wet.value.bodyKind === 'sea',
        freshWater: wet.value.surfacePresent && wet.value.liquid === 'water'
          && (wet.value.bodyKind === 'river' || wet.value.bodyKind === 'lake' || wet.value.bodyKind === 'pool'),
        fertility: rock.value.soil.fertility, ore: rock.value.ores.gradeShare, wood: web.value.cover.share,
        temperatureK: warm.value.annualMeanKelvin, rainMYr: warm.value.annualRainMYr,
      });
    }, seed, { size, halfExtentM })));
}

export function peopleSites(spot: Spot, radiusM: number, most: number, read: Answer<() => Answer<WorldCivilisation>>): Answer<readonly SettlementSite[]> {
  const length = Math.hypot(...spot.direction);
  if (Math.abs(1 - length) > 1e-6 || !Number.isFinite(length) || !Number.isFinite(radiusM) || radiusM < 0 || !Number.isSafeInteger(most) || most < 0) {
    return failed({ kind: 'outside-law', law: 'nearby settlements', says: 'Give a unit direction, a nonnegative radius in metres and a nonnegative whole count.' });
  }
  if (!read.ok) return read;
  const world = read.value();
  if (!world.ok) return world;
  const { radiusM: worldRadiusM } = world.value.causes;
  const nearest = world.value.regions.flatMap(region => region.settlements.sites.flatMap(site => {
    const direction = localToSphereDir(region.centreDir, ...site.centre, worldRadiusM);
    const distanceM = angle(spot.direction, [...direction]) * worldRadiusM;
    return distanceM <= radiusM ? [{ site, distanceM }] : [];
  }));
  return succeeded(nearest.sort((a, b) => a.distanceM - b.distanceM).slice(0, most).map(hit => hit.site));
}
