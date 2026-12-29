import { failed, succeeded } from '../../core/result';
import { atPlace } from '../../engine/run/fields/addressed';
import type { GroundMeasurements } from '../../kinds/land/planet/land/ground/face';
import { readLifeWater } from '../../kinds/land/planet/living/life-water';
import type { AirSeaState } from '../../makers/land/minerals/chemistry-time';
import type { Minerals } from '../../makers/land/minerals/gives';
import type { ConditionsFrom } from '../../makers/life/biospheres/habitat/conditions';
import type { LifeWorld } from '../../makers/life/biospheres';
import type { Answer, PlaceAsked, Take } from '../../universe/address/faces';
import type { SeasonalClimate } from '../world-fields/climate/face';

export type DatedHabitat = ConditionsFrom & Pick<Minerals, 'burialReach'>;

export async function habitatAt(take: Take, asked: PlaceAsked, worldFrom: (chemistry: AirSeaState) => LifeWorld): Promise<Answer<DatedHabitat>> {
  const ground = await atPlace(take, 'ground', asked);
  if (!ground.ok) return ground;
  const climate = await atPlace(take, 'climate', asked);
  if (!climate.ok) return climate;
  const water = await atPlace(take, 'waters', asked);
  if (!water.ok) return water;
  const minerals = await atPlace(take, 'minerals', asked);
  if (!minerals.ok) return minerals;
  if (!('yearAt' in climate.value) || typeof climate.value.yearAt !== 'function') {
    return failed({ kind: 'part-not-in-yet', what: 'climate over a year for the life web' });
  }
  if (!('heatAt' in ground.value) || typeof ground.value.heatAt !== 'function') {
    return failed({ kind: 'part-not-in-yet', what: 'heat from the ground for the life web' });
  }
  if (!('heightAt' in ground.value) || typeof ground.value.heightAt !== 'function') {
    return failed({ kind: 'part-not-in-yet', what: 'terrain heights for the life web' });
  }
  const seasons = climate.value as SeasonalClimate, land = ground.value as GroundMeasurements;
  return succeeded({
    world: worldFrom(minerals.value.profile.airSea),
    ...minerals.value.burialReach && { burialReach: minerals.value.burialReach },
    yearAt: (dir, heightM, cellM) => seasons.yearAt({ direction: [...dir], heightM, cellM }),
    heightAt: (dir, cellM) => land.heightAt({ direction: [...dir], cellM }),
    heatAt: (dir, cellM) => land.heatAt({ direction: [...dir], cellM }),
    waterAt: (dir, _date, cellM) => readLifeWater(depthM => water.value.at({ direction: [...dir], cellM, heightM: -depthM })),
    soilFood: (dir, heightM, cellM) => {
      const seen = minerals.value.at({ direction: [...dir], heightM, cellM });
      return seen.ok ? succeeded(seen.value.soil.fertility) : seen;
    },
  });
}
