import { expect, it } from 'vitest';
import { landKind } from '../../../../../../src/makers/land/terrain/patterns/place';

it.each(['kind-w-europa-ridges', 'kind-w-mars-chaos'])('makes a coarse sheet of %s from no finer ground than its texels', id => {
  const place = landKind(id), { land, bed } = place, base = land.base;
  let asked = 0;
  land.base = (x, y, fp) => { asked++; return base(x, y, fp); };
  const across = 24, texelM = 760;
  for (let y = 0; y < across; y++) for (let x = 0; x < across; x++) bed!(x * texelM, y * texelM, texelM);
  land.base = base;
  // its own place and one node of each width the texel is read at; hollows of 60 m asked thirty-six more
  expect(asked / across ** 2).toBeLessThan(6);
});
