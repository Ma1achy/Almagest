import type { Answer } from '../../universe/address/faces';
import { countedBlock } from '../../makers/cosmos/galaxy/subsystems/stars/starfield/tree/blocks';
import { failed, succeeded } from '../../core/result';
import type { TreeStar } from '../../makers/cosmos/galaxy/subsystems/stars/gives';
import { placeKey } from '../../universe/address/place-key';
import type { StarField, LocatedStar } from './field';
import { catalogueStar } from './reading';

export function blocksOf(field: StarField, galaxy: string, base?: readonly TreeStar[]) {
  const stars = new WeakMap<LocatedStar, TreeStar>();
  const read = (star: LocatedStar) => {
    let row = stars.get(star);
    if (!row) stars.set(star, row = catalogueStar(galaxy, field.unitPc, star));
    return row;
  };
  const absent = (place: TreeStar['place']): Answer<never> => (
    failed({ kind: 'nothing-there', address: placeKey({ galaxy, star: place }), what: 'star' })
  );
  return {
    absent,
    get unitPc() { return field.unitPc; },
    member(place: TreeStar['place']) {
      const star = field.drawn(place);
      return star ? succeeded(read(star)) : absent(place);
    },
    block: countedBlock((level, x, y, z) => level ? field.candidates(level, x, y, z).map(read)
      : base ?? Array.from(field.brightStars(), star => catalogueStar(galaxy, field.unitPc, star))),
  };
}
