import { expect, it } from 'vitest';
import { Hands, wall, type Hole } from '../../../../../../src/makers/built/made/architecture/buildings/solid';
import { Scene } from '../../../../../../src/makers/built/made/living-ground/kit';

const face = wall([0, 0], [4, 0], 0, 4);
const opening: Hole = { u: 2, v: 1, w: 1, h: 2, head: 'flat' };

it.each(['absent', 'constructor'])('names the missing material %s even in grey studies', name => {
  const hands = new Hands(new Scene(), 1, () => 0.01);
  hands.grey = true;
  for (const make of [
    () => hands.courses(name, 0, 4),
    () => hands.lay(face, name, {}),
    () => hands.lay(face, 'ashlar', { quoin: name, fine: 2 }),
    () => hands.ring(face, opening, name, 0.2),
    () => hands.beam([0, 0, 0], [1, 0, 0], 1, 1, name),
    () => hands.block([0, 0, 0], [1, 1, 1], name),
    () => hands.turned([0, 0, 0], [[1, 0], [1, 1]], name),
  ]) expect(make).toThrow(`Broken promise: no matter ${name}`);
});

it('distinguishes a material without courses from a missing material', () => {
  const hands = new Hands(new Scene(), 1, () => 0.01);
  expect(() => hands.courses('oak', 0, 4)).toThrow('Broken promise: no courses for oak');
});
