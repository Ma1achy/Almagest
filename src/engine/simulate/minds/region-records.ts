import type { PlaceWeb } from '../../../makers/life/biospheres/web';
import { kinOf } from '../../../makers/life/minds/kin/record';
import type { MindRecord } from '../../../makers/life/minds/record';

// source: BIPM SI brochure, 0 degrees Celsius is 273.15 K
const ZERO_C = 273.15;

export function regionRecords({ species, meals }: PlaceWeb): ReadonlyMap<string, MindRecord> {
  const mobile = new Set(species.filter(({ record }) => record.role === 'eater' || record.role === 'hunter').map(({ record }) => record.id));
  const records = new Map<string, MindRecord>();
  for (const one of species) {
    const { record, variant, homeRangeM2, speedMS } = one;
    if (!mobile.has(record.id)) continue;
    const base = kinOf(one);
    if (!base) continue;
    const taller = record.body.heightM.value * variant.heightScale / base.body.shoulderM;
    const speedScale = speedMS / base.body.cruiseSpeedMps;
    records.set(record.id, {
      ...base, id: record.id, label: record.name,
      body: {
        ...base.body,
        massKg: record.body.massKg.value * variant.massScale,
        shoulderM: record.body.heightM.value * variant.heightScale,
        cruiseSpeedMps: speedMS,
        topSpeedMps: base.body.topSpeedMps * speedScale,
        spacingM: base.body.spacingM * taller,
      },
      needs: {
        ...base.needs,
        warmthRangeK: [record.needs.coldestMonthC.min + ZERO_C, record.needs.warmestMonthC.max + ZERO_C],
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
