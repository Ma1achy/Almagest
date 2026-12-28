import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { build } from '../../../../../../src/makers/built/made/architecture/build';
import { raise } from '../../../../../../src/makers/built/made/architecture/buildings/kinds';
import { Hands } from '../../../../../../src/makers/built/made/architecture/buildings/solid';
import { way } from '../../../../../../src/makers/built/made/architecture/way';
import { Scene } from '../../../../../../src/makers/built/made/living-ground/kit';

it('keeps the black tent poles and cloth in place for the same seed', () => {
  const tent = build(way('black-tent'), { use: 'home', seed: 1, wealth: 0.5 });
  const hands = new Hands(new Scene(), tent.seed, () => 0.01);
  raise(hands, tent);
  const mesh = hands.M;
  const hash = createHash('sha256');
  for (const a of [mesh.p, mesh.q, mesh.c, mesh.t, mesh.f]) hash.update(a.a.subarray(0, a.n));
  expect(mesh.nt).toBeGreaterThan(0);
  // source: black-tent mesh before typing the poles, seed 1, wealth 0.5
  expect(hash.digest('hex')).toBe('db9568115e5d877da170ca28b4b38629a50d7bf5d3cc5d00ce09a26c0a76e01d');
});
