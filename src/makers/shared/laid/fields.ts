import { succeeded } from '../../../core/result';
import type { Answer, PlaceAsked, Take } from '../../../universe/address/faces';

export const laidFields = [{
  id: 'galaxy.catalogueStarShare',
  name: 'Real sky star share',
  unit: 'share',
  scale: 'galaxy' as const,
  family: 'generation' as const,
  science: 'generation' as const,
  range: [0, 1] as const,
  colour: 'linear' as const,
  shape: 'disc' as const,
  finest: '0.01 kpc',
  cost: 'low',
  state: 'used' as const,
  source: 'makers/shared/laid/face.ts',
  reads: [],
  faces: ['laid'] as const,
  from: async (asked: PlaceAsked, take: Take): Promise<Answer<() => number | null>> => {
    const face = await take('laid');
    if (!face.ok) return face;
    const record = await face.value.of(asked);
    if (!record.ok) return succeeded(() => 0);
    const blend = record.value.skyBlend;
    return succeeded(() => blend ? blend.catalogueShareAt(0.05, 0, 1e-6) : 0);
  },
}] as const;
