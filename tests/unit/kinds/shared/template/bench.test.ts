import { expect, it } from 'vitest';
import { changeAtPx, edges, lineup } from '../../../../../tools/measure/kinds/levels';
import { benchWorld, sample } from '../../../../../tools/measure/kinds/example';
import { template } from '../../../../../src/kinds/shared/template';
import { scenes } from '../../../../../src/kinds/shared/template/scenes';
import { tree } from '../../../../../src/kinds/life/tree';
import { SPRAYS } from '../../../../../src/kinds/life/tree/levels';
import { treeAt } from '../../../../../src/engine/simulate/life/tree/record';
import { TREES } from '../../../../../src/makers/life/flora/trees/all';
import { treeErrorM } from '../../../../../src/engine/simulate/life/tree/detail';
import { choose, inPixels } from '../../../../../src/engine/run/level/choose';
import { ballMesh } from '../../../../../src/engine/simulate/surface/ball';
import { onWorld } from '../../../../../tools/measure/kinds/site';
import { Things } from '../../../../../src/engine/run/things/index';
import { groundOf } from '../../../../../src/engine/simulate/surface/frame';

it('draws all levels at the same distance and still waits for the real mesh', () => {
  const { item } = sample(template, scenes, 0);
  const { shown, pose } = lineup(template, item, 1, scenes[0]!.sun);
  const row = pose(0), off = inPixels(200, 1000, 1);
  expect(row.items.map(i => choose(shown, i.data, off, () => true).draw)).toEqual([0, 1, 2]);
  expect(choose(shown, row.items[2]!.data, off, () => false)).toEqual({ want: 2, draw: 0 });
  expect(choose(template, item.data, off, () => true).draw).toBe(0);
  expect(pose(Math.PI).items[0]!.place.turn[2]).toBeCloseTo(1);
  const r = shown.reachM(item);
  expect(changeAtPx(template, item, 0, 1000, 1)).toBeCloseTo(2 * r * 1000 / (146 + r));
  expect(changeAtPx(template, item, 2, 1000, 1)).toBeNull();
  expect(benchWorld().spheres.map(s => s.id)).toEqual(['sun a', 'world']);
  expect(benchWorld().spheres[1]!.land).toBeUndefined();
  const things = new Things(), world = benchWorld();
  const eye = onWorld(world, 1, shown, pose(0), things);
  expect(eye.place?.at.frame.id).toBe(groundOf(world, 'world'));
  expect(eye.flyPos?.every(Number.isFinite)).toBe(true);
  expect([...things.index.all()].map(e => choose(e.kind, e.item.data, off, () => true).draw)).toEqual([0, 1, 2]);
});

it('previews each tree level while the same tree outside the bench uses measured errors', () => {
  const site = scenes[0]!;
  const oak = treeAt(0, site.items[0]!.place, { species: 'oak', stand: 1, g: 10 }, 1, .5);
  const { shown, pose } = lineup(tree, oak, 1, site.sun);
  const off = inPixels(10, 1000, 1);
  const measured = (i: number) => ({ lengthM: i < 4 ? 1 : 0, light: 0 });
  const draw = (data: typeof oak.data) => choose(shown, data, off, () => true, measured, 7).draw;
  expect(pose(0).items.map(item => draw(item.data))).toEqual(tree.levels.map((_, i) => i));
  // source: kinds/life/tree/levels.ts, the sprays without a mesh come before the first mesh, whose own number is one
  const mesh4 = SPRAYS.length;
  expect(draw(oak.data)).toBe(4);
  expect(tree.levels[mesh4]!.error(oak.data).lengthM).toBe(treeErrorM(TREES.oak!.leaf)[0]);
  expect(tree.levels[mesh4]!.bytes(oak.data)).toBeGreaterThan(0);
});

it('keeps the chosen seed and rejects missing addresses', () => {
  expect(sample(template, scenes, 1)).not.toEqual(sample(template, scenes, 0));
  expect(sample(template, scenes, 1)).toEqual(sample(template, scenes, 1));
  expect(() => sample(template, scenes, 0, 'missing')).toThrow('address');
  const k = { ...template, place: { layers: [{ cellM: 1, reachM: 1 }], items: function* () { yield scenes[0]!.items[0]!; } } };
  expect(sample(k, scenes, 0, 'site|0|0,0,0|0|template|0').item.data).toEqual(scenes[0]!.items[0]!.data);
  expect(() => sample(k, scenes, 0, 'site|0|0,0,0|0|template|1')).toThrow('No such item');
});

it('finds a missing face and a doubled face', () => {
  const { index } = ballMesh(1);
  expect(edges(index)).toEqual({ open: 0, shared: 0 });
  expect(edges(index.slice(3)).open).toBe(3);
  expect(edges(new Uint32Array([...index, ...index.slice(0, 3)])).shared).toBe(3);
});
