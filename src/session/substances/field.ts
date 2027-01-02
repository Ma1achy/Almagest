import type { GroundSample } from './gives';
import { texelM } from '../../core/math/geometry/cube';
import { surfaceFault } from '../../engine/simulate/matter/surface/fault';
import { succeeded } from '../../core/result';
import type { Field } from '../../search/field';

function materialField(id: string, name: string, read: (sample: GroundSample) => number | string): Field {
  return {
    id, name, unit: 'm', scale: 'ground',
    family: 'physics', shape: 'ground', colour: 'linear', range: 'sample', state: 'used',
    finest: 'ground cell', cost: 'one ground sample', source: 'Ground material recipe', reads: [], faces: ['substances'],
    from: async (asked, take) => {
      const face = await take('substances');
      if (!face.ok) return face;
      const catalogue = await face.value.of(asked);
      if (!catalogue.ok) return catalogue;
      return succeeded(({ body, point }) => {
        const world = body();
        if (!world || !point.dir || point.groundLevel === undefined) return undefined;
        const result = catalogue.value.at({ direction: point.dir, cellM: texelM(world.radius, point.groundLevel) });
        return result.ok ? read(result.value) : surfaceFault(result.error);
      });
    },
  };
}

export const materialFields = [
  materialField('ground.materialRelief', 'Material relief', ({ recipe }) => recipe.reliefM),
  materialField('ground.materialSpacing', 'Piece spacing', ({ recipe }) => recipe.layers?.pieces.spacingM ?? 'Piece spacing not in yet'),
  materialField('ground.materialGrain', 'Ground grain size', sample => sample.grainM ?? 'Grain size not in yet'),
];
