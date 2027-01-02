import { succeeded } from '../core/result';
import type { Field } from '../search/field';

export const guideFields: readonly Field[] = [{
  id: 'universe.guideFound',
  name: 'Field guide discoveries',
  unit: 'count',
  scale: 'universe',
  family: 'generation',
  science: 'generation',
  range: [0, 200],
  colour: 'linear',
  shape: 'epoch',
  finest: 'place',
  cost: 'low',
  state: 'used',
  source: 'guide/face.ts',
  reads: [],
  faces: ['guide'],
  from: async (asked, take) => {
    const face = await take('guide');
    if (!face.ok) return face;
    const opened = await face.value.of(asked);
    if (!opened.ok) return opened;
    const guide = opened.value;
    return succeeded(() => guide.entries().filter(entry => entry.found).length);
  },
}];
