import { expect, it } from 'vitest';
import { causalRingsOf } from '../../../../../src/universe/births/satellites/rings';
import { makeSystem } from '../../../../../src/universe/systems/make';

it('dates a ring that is gone from the grown system by its own record', () => {
  const ringed = Array.from({ length: 200 }, (_, seed) => makeSystem({ seed, mass: 1, age: 4.6, metals: 0.05 })).find(s => s.bodies.some(b => b.ring && b.ring.depth > 0))!;
  const grown = { ...ringed, bodies: ringed.bodies.map(b => ({ ...b, ring: undefined })) };
  const agesMyr = ringed.spec.age * 1000;
  expect(causalRingsOf(ringed, 0n, agesMyr, grown)).toEqual(causalRingsOf(ringed, 0n, agesMyr));
});
