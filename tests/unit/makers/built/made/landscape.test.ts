import { expect, it } from 'vitest';
import { SPECIES } from '../../../../../src/makers/life/flora/growth/species';
import { gentle } from '../../../../../src/makers/life/flora/places/sites';
import { Scene } from '../../../../../src/makers/built/made/living-ground/kit';
import { draw } from '../../../../../src/makers/built/made/living-ground/trees';
import { landscape } from '../../../../../src/makers/built/made/living-ground/landscape';
import { stones } from '../../../../../src/makers/life/flora/places/between';
import { country } from '../../../../../src/makers/life/flora/sites/causes/land';
import { hash4 } from '../../../../../src/makers/life/flora/growth/kit';
import { stone } from '../../../../../src/makers/life/flora/herbs/plants';

it('makes the floor and the water of a planted scene', () => {
  const site = gentle(3, { T: 10, wet: 1, cover: 0, water: 1 });
  const { scene } = landscape({
    site, trees: [], stems: [], herbs: [], eye: [0, 0], high: 2,
    to: [0, 0], reach: 10, herb: 0, stones: 0, litter: 0,
  });
  expect(scene.mesh[0]!.nt).toBe(520 * 520 * 2);
  expect(scene.mesh.at(-1)!.nt).toBe(2);
  expect(scene.mesh.at(-1)!.p.a[2]).toBe(1);
  expect(scene.mat.at(-1)!.kind).toBe(3);
});

it('places individual branches, shared trees and crowns with the same stem coordinates', () => {
  const scene = new Scene();
  const stems = [2, 30, 80, 220, 700].map((x, id) => ({
    x, y: 0, z: 0, S: SPECIES.birch!, age: 0.7, crowd: 0, side: [0, 0, 0] as [number, number, number],
    lean: 0, yaw: 0, id, T: 10, wet: 0.4, bush: false, R: 1,
  }));
  const stats = draw(scene, stems, { eye: [0, 0, 1], look: { skin: 64 }, wind: { at: () => [2, 1], t: 1 } });
  expect(stats.n).toEqual([1, 1, 1, 1, 1]);
  expect(scene.vol).toHaveLength(2);
  const placed: number[] = [];
  scene.instances((_, m) => placed.push(m[3]!));
  expect(placed).toEqual(stems.map(s => s.x));
});

it('uses the stone maker’s seeded roundness in each size class', () => {
  const scene = new Scene(), expected = new Scene();
  stones(scene, country({ seed: 5, cause: { T: 10, swing: 5, wet: 0.5, soil: 1, age: 10 } }), { eye: [0, 0, 1], dir: 0, half: 1, much: 0 });
  for (let i = 0; i < 9; i++) stone(expected, i, (hash4(i, 1, 5, 3) & 0xffffff) / 0x1000000, i < 5 ? 26 : 16);
  expect(scene.mesh.map(m => m.p.a)).toEqual(expected.mesh.map(m => m.p.a));
});
