import { failed, succeeded } from '../../../../../../../core/result';
import type { Field } from '../../../../../../../search/field';

export const catalogueLight: Field = {
  id: 'star.catalogueLight', name: 'Red light before dust', unit: 'solar r-band luminosities', scale: 'star',
  family: 'physics', shape: 'sun', colour: 'linear', range: 'sample', state: 'used',
  finest: 'one stellar address', cost: 'one catalogue lookup', source: 'Star tree', reads: [], faces: ['star-tree'],
  from: async (asked, take) => {
    const face = await take('star-tree');
    if (!face.ok) return face;
    const tree = await face.value.of(asked);
    if (!tree.ok) return tree;
    if (!tree.value.branches) return failed({ kind: 'part-not-in-yet', what: 'stellar branches' });
    const found = tree.value.branches.star(asked.address);
    return found.ok ? succeeded(() => found.value.lightLsunR) : found;
  },
};
