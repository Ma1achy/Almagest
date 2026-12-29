import { succeeded } from '../../../../core/result';
import type { PlaceAsked, Take } from '../../../../universe/address/faces';

export const buildingFields = [{
  id: 'things.building-repair', name: 'Building repair', unit: 'share remaining', scale: 'things',
  family: 'generation', range: [0, 1], colour: 'linear', shape: 'ground', state: 'used',
  finest: 'one building', cost: 'one dated plot', source: 'buildings',
  reads: ['dated town plots', 'regional wetness', 'wall substance'], faces: ['buildings'],
  async from(asked: PlaceAsked, take: Take) {
    const face = await take('buildings');
    if (!face.ok) return face;
    const building = await face.value.of(asked);
    return building.ok ? succeeded(() => building.value.repairShare) : building;
  },
}] as const;
