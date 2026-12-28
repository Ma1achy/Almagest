import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { Scene as Flora } from '../../../../../src/makers/life/flora/growth/kit';
import '../../../../../src/makers/life/flora/herbs';
import { plant } from '../../../../../src/makers/life/flora/herbs/plants';
import { Scene } from '../../../../../src/makers/built/made/living-ground/kit';

function spray(scene: Flora) {
  for (const distance of [1, 2, 4]) plant(scene, 'meadowsweet', 1, distance);
  return scene.mesh.map(mesh => [
    mesh.nt, createHash('sha256').update(mesh.p.a.subarray(0, mesh.p.n)).digest('hex'),
  ]);
}

it('keeps one seed stream through the leaves, stems and flowers of made plants', () => {
  // source: living-ground/plants/herbs, meadowsweet seed 1 before consolidation
  expect(spray(new Scene())).toEqual([
    [85548, 'e0a9b086594e7d2961884b06366860d2be8ffad7197ac679a2998b0a64aded88'],
    [42312, '650626be0b491b21ad28898b030c8e3c5bcd6e7b31296ce87c95f2e799267e4e'],
    [2008, 'c729ed7d86996f9e7d7e98b2a7ce4f7200b5ad9959e3bbba46ca244a93a5bb58'],
  ]);
});

it('keeps separate stems and thinner sprays in the flora catalogue', () => {
  // source: flora/herbs, meadowsweet seed 1 before consolidation
  expect(spray(new Flora())).toEqual([
    [44076, '3f0c59521ebea1601204f381e4437833b527011f036781414852b376b92a9c96'],
    [6024, 'af972871de2519cac66909cb0e222ad73b97fbc19c118c55d15f241c61e2e7e8'],
    [2008, '27243ea078a40043b5322d23f55e0a0ec8e25e3ff5621fee3b93fc481b9928f6'],
  ]);
});

it('passes the plant stream into a composite herb before growing its outer leaves', () => {
  const scene = new Scene();
  plant(scene, 'heliconia', 1);
  // source: living-ground/plants/herbs, heliconia seed 1 before consolidation
  expect(scene.mesh[0]!.p.a[0]).toBe(0.02140090800821781);
});
