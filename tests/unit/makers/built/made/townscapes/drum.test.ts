import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { drum, type Drum } from '../../../../../../src/makers/built/made/architecture/buildings/house/great';
import { Hands } from '../../../../../../src/makers/built/made/architecture/buildings/solid';
import { Scene } from '../../../../../../src/makers/built/made/living-ground/kit';

it('keeps slit reveals, stone dressing and broken glazing on openings snapped to courses', () => {
  const tower: Drum = {
    c: [0, 0], r: 2, lean: 0, spread: 0, z0: 2, h: 4, t: 0.4, name: 'rubble', cap: 'none',
    open: [
      { u: 2, v: 1, w: 0.3, h: 1.3, head: 'flat', fill: 'slit', dress: 'none' },
      { u: 5, v: 1, w: 1, h: 1.6, head: 'round', fill: 'casement', dress: 'ashlar', broken: 0.5 },
    ],
  };
  const hands = new Hands(new Scene(), 1, () => 0.01);
  const drips = drum(hands, tower);
  expect(drips).toHaveLength(tower.open.length);
  const mesh = hands.M;
  const hash = createHash('sha256');
  for (const a of [mesh.p, mesh.q, mesh.c, mesh.t, mesh.f]) hash.update(a.a.subarray(0, a.n));
  // source: round wall mesh before typing its openings, seed 1
  expect(hash.digest('hex')).toBe('d1ccb28bbce39b046b765bc81a758adf40f94bf55862cd3d0e4bef590f45e449');
});
