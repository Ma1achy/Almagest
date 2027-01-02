import { failed, succeeded } from '../../../../../../../core/result';
import type { Answer, FaceName, PlaceAsked, Take } from '../../../../../../../universe/address/faces';

export const catalogueLight = {
  id: 'star.catalogueLight', name: 'Red light before dust', unit: 'solar r-band luminosities', scale: 'star' as const,
  family: 'physics' as const, shape: 'sun' as const, colour: 'linear' as const, range: 'sample' as const, state: 'used' as const,
  finest: 'one stellar address', cost: 'one catalogue lookup', source: 'Star tree', reads: [] as readonly string[],
  faces: ['star-tree'] as readonly FaceName[],
  from: async (asked: PlaceAsked, take: Take): Promise<Answer<() => number>> => {
    const face = await take('star-tree');
    if (!face.ok) return face;
    const tree = await face.value.of(asked);
    if (!tree.ok) return tree;
    if (!tree.value.branches) return failed({ kind: 'part-not-in-yet', what: 'stellar branches' });
    const found = tree.value.branches.star(asked.address);
    return found.ok ? succeeded(() => found.value.lightLsunR) : found;
  },
} as const;
