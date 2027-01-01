import { failed, succeeded } from '../../core/result';
import { atPlace } from '../../engine/run/fields/addressed';
import { readLifeWater } from '../../kinds/land/planet/living/life-water';
import type { AirSeaState } from '../../makers/land/minerals/chemistry-time';
import type { Minerals } from '../../makers/land/minerals/gives';
import type { ConditionsFrom } from '../../makers/life/biospheres/habitat/conditions';
import type { LifeWorld } from '../../makers/life/biospheres';
import type { Answer, PlaceAsked, Take } from '../../universe/address/faces';

export type DatedHabitat = ConditionsFrom & Pick<Minerals, 'burialReach'> & {
  // source: kinds/land/planet/land/ground/face.ts, all that the unchanged heights of a world hang on
  readonly heightsOf?: string;
};

export async function habitatAt(take: Take, asked: PlaceAsked, worldFrom: (chemistry: AirSeaState) => LifeWorld): Promise<Answer<DatedHabitat>> {
  const ground = await atPlace(take, 'ground', asked);
  if (!ground.ok) return ground;
  const climate = await atPlace(take, 'climate', asked);
  if (!climate.ok) return climate;
  const water = await atPlace(take, 'waters', asked);
  if (!water.ok) return water;
  const minerals = await atPlace(take, 'minerals', asked);
  if (!minerals.ok) return minerals;
  const changes = await atPlace(take, 'changes', asked);
  if (!changes.ok) return changes;
  const { yearAt } = climate.value, { heatAt, reliefAt, land, radiusM } = ground.value;
  if (!yearAt) {
    return failed({ kind: 'part-not-in-yet', what: 'climate over a year for the life web' });
  }
  if (!heatAt) {
    return failed({ kind: 'part-not-in-yet', what: 'heat from the ground for the life web' });
  }
  if (!reliefAt) {
    return failed({ kind: 'part-not-in-yet', what: 'terrain heights for the life web' });
  }
  return succeeded({
    world: worldFrom(minerals.value.profile.airSea),
    ...land && changes.value.tileDates?.length === 0 && { heightsOf: JSON.stringify([asked.address, land, radiusM]) },
    ...minerals.value.burialReach && { burialReach: minerals.value.burialReach },
    yearAt: (dir, heightM, cellM) => yearAt({ direction: [...dir], heightM, cellM }),
    heightAt: (dir, cellM) => reliefAt({ direction: [...dir], cellM }),
    heatAt: (dir, cellM) => heatAt({ direction: [...dir], cellM }),
    waterAt: (dir, _date, cellM) => readLifeWater(depthM => water.value.at({ direction: [...dir], cellM, heightM: -depthM })),
    soilFood: (dir, heightM, cellM) => {
      const seen = minerals.value.at({ direction: [...dir], heightM, cellM });
      return seen.ok ? succeeded(seen.value.soil.fertility) : seen;
    },
  });
}
