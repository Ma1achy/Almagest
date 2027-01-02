import { texelM } from '../../core/math/geometry/cube';
import { succeeded } from '../../core/result';
import { atPlace } from '../../engine/run/fields/addressed';
import { share, type Field, type Sample } from '../../search/field';
import type { Answer } from '../../universe/address/faces';
import { viewFaultWords } from './faults';

export const goodViewFields: readonly Field[] = [{
  id: 'planet.goodView',
  name: 'View score',
  unit: 'score',
  scale: 'planet',
  shape: 'globe',
  family: 'physics',
  science: 'geology',
  range: share,
  colour: 'linear',
  state: 'used',
  finest: 'ground cell',
  cost: 'one sightline and light score',
  source: 'Good views face',
  reads: ['planet.height'],
  faces: ['good-views'],
  async from(asked, take): Promise<Answer<Sample>> {
    const opened = await atPlace(take, 'good-views', asked);
    if (!opened.ok) return opened;
    const views = opened.value;
    return succeeded(({ body, point }) => {
      const world = body();
      if (!point.dir || !world) return null;
      const scored = views.scoreNow({
        direction: point.dir,
        cellM: texelM(world.radius, point.groundLevel ?? 0),
      });
      return scored.ok ? scored.value : viewFaultWords(scored.error);
    });
  },
}];
