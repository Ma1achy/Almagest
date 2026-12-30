import { succeeded } from '../../../../core/result';
import type { Answer, PlaceAsked, Take } from '../../../../universe/address/faces';
import { seconds, steps, YEAR_S } from '../../../../universe/time/clock';
import type { Happenings } from '../gives';

const ONE_YEAR = steps(YEAR_S);

function fromHappenings(read: (calendar: Happenings, asked: PlaceAsked) => Answer<number | null>) {
  return async (asked: PlaceAsked, take: Take): Promise<Answer<() => number | null>> => {
    const face = await take('happenings');
    if (!face.ok) return face;
    const cal = await face.value.of(asked);
    if (!cal.ok) return cal;
    const value = read(cal.value, asked);
    return value.ok ? succeeded(() => value.value) : value;
  };
}

export const happeningFields = [
  {
    id: 'system.happeningsYear',
    name: 'Happenings in the next year',
    unit: 'count/yr',
    scale: 'system' as const,
    family: 'physics' as const,
    science: 'physics' as const,
    range: 'sample' as const,
    colour: 'linear' as const,
    shape: 'system' as const,
    finest: 'one star system',
    cost: 'one calendar span',
    state: 'used' as const,
    source: 'makers/shared/happenings/face.ts',
    reads: [] as const,
    faces: ['happenings'] as const,
    from: fromHappenings((cal, asked) => {
      const told = cal.between({ from: asked.moment, to: asked.moment + ONE_YEAR });
      if (!told.ok) return told;
      const extra = told.value.tooMany.reduce((sum, item) => sum + Math.round(item.about), 0);
      return succeeded(told.value.happenings.length + extra);
    }),
  },
  {
    id: 'planet.activeHappenings',
    name: 'Active happenings now',
    unit: 'count',
    scale: 'planet' as const,
    family: 'physics' as const,
    science: 'physics' as const,
    range: 'sample' as const,
    colour: 'linear' as const,
    shape: 'body' as const,
    finest: 'one world',
    cost: 'one instant calendar query',
    state: 'used' as const,
    source: 'makers/shared/happenings/face.ts',
    reads: [] as const,
    faces: ['happenings'] as const,
    from: fromHappenings((cal, asked) => {
      const told = cal.between({ from: asked.moment, to: asked.moment + 1n });
      return told.ok ? succeeded(told.value.happenings.length) : told;
    }),
  },
  {
    id: 'planet.nextHappeningS',
    name: 'Time to next happening',
    unit: 's',
    scale: 'planet' as const,
    family: 'physics' as const,
    science: 'physics' as const,
    range: 'sample' as const,
    colour: 'powers of ten' as const,
    shape: 'body' as const,
    finest: 'one world',
    cost: 'one calendar next search',
    state: 'used' as const,
    source: 'makers/shared/happenings/face.ts',
    reads: [] as const,
    faces: ['happenings'] as const,
    from: fromHappenings((cal, asked) => {
      const next = cal.next(asked.moment);
      return succeeded(next.ok ? Math.max(0, seconds(next.value.start - asked.moment)) : null);
    }),
  },
] as const;
