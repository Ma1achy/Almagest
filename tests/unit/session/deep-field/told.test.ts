import { expect, it } from 'vitest';
import { facesOfCard } from '../../../../src/session/star-systems/births/reader';
import { NONE } from '../../../../src/universe/common';

it('the card that tells a world to the hands may read its crust and its climate', async () => {
  const take = facesOfCard('surface', { seed: 1, how: NONE });
  for (const face of ['crust', 'climate'] as const) expect((await take(face)).ok, face).toBe(true);
});
