import { expect, it, vi } from 'vitest';
import { Scene } from '../../../../../src/makers/life/flora/growth/kit';
import { lying } from '../../../../../src/makers/life/flora/places/place';
import { record } from '../../../../../src/core/tape/record.dev';

function field(scene: Scene) {
  const site = { at: () => ({ z: 0, gx: 0, gy: 0, T: 20, wet: 0.4, soil: 0.1 }), seed: 37, cover: 0 };
  lying(scene, site, [], { eye: [0, 1, 0], reach: 2, stones: 1, col: [0.3, 0.2, 0.1] });
}

it('makes only the seven stone variants and gives each placement independent mesh buffers', () => {
  const scene = new Scene(), material = vi.spyOn(scene, 'material');
  field(scene);
  expect(scene.mesh.length).toBeGreaterThan(7);
  expect(material, 'Make each stone once per field').toHaveBeenCalledTimes(7);
  expect(scene.ni).toBe(scene.mesh.length);
  const groups = new Map<number, number>();
  for (const [i, mesh] of scene.mesh.entries()) {
    const key = mesh.c.a[0]!, first = groups.get(key);
    if (first === undefined) groups.set(key, i);
    else {
      const source = scene.mesh[first]!;
      expect(mesh.p.a.buffer).not.toBe(source.p.a.buffer);
      expect(mesh.q.a.buffer).not.toBe(source.q.a.buffer);
      expect(mesh.m).not.toBe(source.m);
      expect(mesh.q.a.every((v, j) => Object.is(v, source.q.a[j]))).toBe(true);
    }
  }
  expect(groups.size).toBe(7);
});

it('records every draw even for repeated stone shapes', () => {
  const scene = new Scene();
  const { steps } = record(() => field(scene));
  const draws = steps[0]!.draws.rand!;
  expect(draws.count).toBeGreaterThan(scene.mesh.reduce((n, mesh) => n + mesh.nv, 0));
});
