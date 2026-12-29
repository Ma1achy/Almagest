import { succeeded } from '../../../core/result';
import type { PlaceAsked, Take } from '../../../universe/address/faces';
import { atPlace } from '../../run/fields/addressed';

export const farmFields = [{
  id: 'planet.fieldArea', name: 'Planned field area', unit: 'm²', scale: 'planet',
  family: 'generation', range: 'sample', colour: 'linear', shape: 'body', state: 'used',
  finest: 'field boundary', cost: 'dated land survey', source: 'farmland',
  reads: ['dated settlements', 'surface water'], faces: ['farmland'],
  async from(asked: PlaceAsked, take: Take) {
    const farmland = await atPlace(take, 'farmland', asked);
    if (!farmland.ok) return farmland;
    let areaM2 = 0;
    for (const region of farmland.value.regions) for (const cell of region.cells) {
      for (const field of cell.fields) areaM2 += field.planAreaM2;
    }
    return succeeded(() => areaM2);
  },
}] as const;
