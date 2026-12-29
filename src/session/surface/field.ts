import { texelM } from '../../core/math/geometry/cube';
import { succeeded } from '../../core/result';
import type { Field, Sample } from '../../search/field';
import { surfaceFault } from '../../engine/render/matter/surface/answers';

export const surfaceField: Field = {
  id: 'ground.surface', name: 'Surface recipe', unit: 'name', scale: 'ground', shape: 'ground',
  family: 'chemistry', range: null, colour: 'linear', finest: 'ground cell', cost: 'one surface sample',
  state: 'not in yet', source: 'The picture face and map sampling by place are not in yet', reads: ['picture'],
  async from(asked, take) {
    const face = await take('picture');
    if (!face.ok) return face;
    const opened = await face.value.of(asked);
    if (!opened.ok) return opened;
    const sample: Sample = ({ body, point }) => {
      const world = body();
      if (!world || !point.dir || point.groundLevel === undefined) return;
      const found = opened.value.surface({ direction: point.dir, cellM: texelM(world.radius, point.groundLevel) });
      return found.ok ? found.value.stuffId : surfaceFault(found.error);
    };
    return succeeded(sample);
  },
};
