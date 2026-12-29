/** Every picture of the makers opens by its name: it has its numbers in views.json. */
import { expect, it } from 'vitest';
import { PICTURES } from '../../../src/made/pictures';
import { LISTED, PICTURED } from '../../../src/made/stage';
import { systemOf } from '../../../src/photometric/body/living/scenes';

/** Open to nobody: more triangles than a core in the browser may hold. */
const TOO_LARGE = ['two-fell'];
it('opens by its name, and all that the list names', () => {
  expect(PICTURES.map(p => p[0]).filter(n => !PICTURED(n) && !TOO_LARGE.includes(n))).toEqual([]);
  for (const [n] of [...PICTURES.filter(p => !TOO_LARGE.includes(p[0])), ...LISTED]) expect(systemOf(`made ${n}`)?.laid?.length, n).toBe(1);
});
