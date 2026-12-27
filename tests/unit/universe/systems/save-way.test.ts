import { expect, it } from 'vitest';
import { bodyOf } from '../../../../src/universe/systems/record';

it('an added body whose number has many digits is placed where it says', async () => {
  const { makeSystem } = await import('../../../../src/universe/systems/make'), { applyEdits } = await import('../../../../src/universe/systems/edit');
  const made = makeSystem({ seed: 11, mass: 1, age: 4.6, metals: 0, stars: 1 });
  for (const n of [1, 64, 900000001]) {
    const { system, unplaced } = applyEdits(made, { [`+A#${n}`]: 'planet', [`+A#${n}-#${n + 1}`]: 'moon', [`+A~#${n + 2}`]: 1.5e11 });
    expect(unplaced).toEqual([]);
    expect(bodyOf(system, `A#${n}`)!.about).toBe('A');
  }
});

it('a star a millionth heavier is about a millionth larger, and its worlds about as warm', async () => {
  const { makeSystem } = await import('../../../../src/universe/systems/make'), { edited } = await import('../../../../src/universe/systems/edit');
  for (const [mass, age] of [[1, 4.6], [1.2, 6], [1.1, 9], [2, 1], [5, .09]] as const) {
    const made = makeSystem({ seed: 7, mass, age, metals: 0, stars: 1 }), a = bodyOf(made, 'A')!, next = edited(made, { 'A.mass': a.mass * 1.000001 }), b = bodyOf(next, 'A')!;
    expect(b.radius / a.radius).toBeCloseTo(1, 4);
    expect(b.temperature / a.temperature).toBeCloseTo(1, 4);
    for (const p of made.bodies.filter(x => x.kind === 'planet')) expect(bodyOf(next, p.id)!.warmth / p.warmth).toBeCloseTo(1, 4);
  }
});
