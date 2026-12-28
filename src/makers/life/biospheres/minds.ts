import { byName, draw } from '../../../core/random/chain';
import type { Moment } from '../../../universe/time/clock';
import type { MediaUse } from './habitat/media';
import type { NumbersNow } from './habitat/swings';
import type { Meal, PlaceWeb } from './web';

interface MindPopulation {
  readonly speciesId: string;
  readonly name: string;
  readonly role: 'eater' | 'hunter';
  readonly media: MediaUse;
  readonly expectedCount: number;
  readonly count: number;
  readonly groupCount: number;
  readonly groupSize: number;
  readonly massKg: number;
  readonly speedMS: number;
  readonly homeRangeM2: number;
  readonly activityNow: number;
  readonly foods: readonly Meal[];
  readonly eatenBy: readonly Meal[];
  readonly shelterIds: readonly string[];
}

export interface MindsSummary { readonly moment: Moment; readonly areaM2: number; readonly populations: readonly MindPopulation[] }

export function animalPopulationsForMinds(web: PlaceWeb, now: readonly NumbersNow[], areaM2: number, worldSeed: number, areaKey: string): MindsSummary {
  const numbers = new Map(now.map(n => [n.speciesId, n.densityPerKm2 / 1e6]));
  const populations = web.species.flatMap(({ record, variant, groupSize, speedMS, homeRangeM2, activity }): MindPopulation[] => {
    if (record.role !== 'eater' && record.role !== 'hunter') return [];
    const expectedCount = numbers.get(record.id)! * Math.max(0, areaM2), whole = Math.floor(expectedCount);
    const count = whole + Number(draw(byName(worldSeed, 'stand', `${areaKey}:${record.id}`), 'minds.count') < expectedCount - whole);
    return [{
      speciesId: record.id, name: record.name, role: record.role, media: record.media, expectedCount, count, groupSize, groupCount: count ? Math.max(1, Math.round(count / groupSize)) : 0,
      massKg: record.body.massKg.value * variant.massScale, speedMS, homeRangeM2, activityNow: activity,
      foods: web.meals.filter(m => m.eaterId === record.id), eatenBy: web.meals.filter(m => m.foodId === record.id), shelterIds: web.relations.filter(r => r.kind === 'bears' && r.toId === record.id).map(r => r.fromId),
    }];
  });
  return { moment: web.moment, areaM2, populations };
}
