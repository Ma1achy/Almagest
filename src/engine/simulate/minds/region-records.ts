import type { PlaceWeb } from '../../../makers/life/biospheres/web';
import { animalBaseId } from '../../../makers/life/fauna/cast/matching';
import { BASE_MIND_RECORDS } from '../../../makers/life/minds/bases';
import type { MindRecord } from '../../../makers/life/minds/record';

export function regionRecords({ species, meals }: PlaceWeb): ReadonlyMap<string, MindRecord> {
  const mobile = new Set(species.filter(({ record }) => record.role === 'eater' || record.role === 'hunter').map(({ record }) => record.id));
  const records = new Map<string, MindRecord>();
  for (const { record, variant, homeRangeM2, speedMS } of species) {
    if (!mobile.has(record.id)) continue;
    const baseId = animalBaseId(record.baseDesign.originalName);
    const base = BASE_MIND_RECORDS.find(candidate => candidate.baseId === baseId);
    if (!base || record.origin === 'imagined' && base.category !== 'imagined') continue;
    const speedScale = speedMS / base.body.cruiseSpeedMps;
    records.set(record.id, {
      ...base, id: record.id, label: record.name,
      body: {
        ...base.body,
        massKg: record.body.massKg.value * variant.massScale,
        shoulderM: record.body.heightM.value * variant.heightScale,
        cruiseSpeedMps: speedMS,
        topSpeedMps: base.body.topSpeedMps * speedScale,
      },
      needs: {
        ...base.needs,
        preyIds: meals.filter(meal => meal.eaterId === record.id && mobile.has(meal.foodId)).map(meal => meal.foodId),
      },
      fears: {
        ...base.fears,
        predators: meals.filter(meal => meal.foodId === record.id && mobile.has(meal.eaterId)).map(meal => meal.eaterId),
      },
      bonds: { ...base.bonds, homeRadiusM: Math.sqrt(homeRangeM2 / Math.PI) },
    });
  }
  return records;
}
