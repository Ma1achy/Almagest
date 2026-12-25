import { expect, it } from 'vitest';
import { HOLM_TREES } from '../../../src/flora/trees/invent';
import { INVENTED, TREES } from '../../../src/flora/trees/all';
import { HOLM, body, frameOf, isles } from '../../../src/ground/isles/isles';
import { treesOn } from '../../../src/ground/isles/growth';

const all = isles(HOLM, -6000, -6000, 6000, 6000, 12);
it('grows the old maker\'s woods on the pieces, and nothing on a splinter', () => {
  // Counted in alien-lands (cloud/alien-lands acf744467) by its own code: the same trees at the same feet.
  expect([3, 8].map(k => treesOn(HOLM, all[k]!).length)).toEqual([5363, 102]);
  expect(treesOn(HOLM, all[20]!)).toEqual([]);
}, 60000);
it('stands every tree on rock, upright on the land\'s axes', () => {
  const i = all[8]!, B = body(i), from = frameOf(i).from;
  for (const t of treesOn(HOLM, i)) { const [x, y, z] = from(t.at); expect(B.f(x, y, z - 0.4)).toBeGreaterThan(0); expect(B.f(x, y, z + 1.2)).toBeLessThanOrEqual(0); expect(t.stem.S.name).not.toBe('holm-giant'); }
});
it('its kinds are known to the tree maker, with matter of their own', () => { for (const k of Object.keys(HOLM_TREES)) { expect(TREES[k]).toBe(HOLM_TREES[k]); expect(INVENTED.has(k)).toBe(true); } });
