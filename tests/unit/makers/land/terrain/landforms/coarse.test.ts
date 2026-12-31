import { expect, it, vi } from 'vitest';
import { REGIMES } from '../../../../../../src/makers/land/terrain/landforms/erosion/dunes';
import { Sand, total } from '../../../../../../src/makers/land/terrain/landforms/erosion/sand';
import { SITES, isSlow } from '../../../../../../src/makers/land/terrain/landforms/sites';
import { give, keep, madeOf } from '../../../../../../src/makers/land/terrain/landforms/store';

it('gives the coarse form of every slow place without letting any wind blow', () => {
  const run = vi.spyOn(Sand.prototype, 'run');
  const slow = Object.keys(SITES).filter(isSlow);
  expect(slow).toEqual(expect.arrayContaining(['dunes-star-ground', 'slide-earth', 'rift-air', 'folds-air', 'ice-chaos', 'cliffs-canyon', 'joined-desert']));
  for (const id of slow) {
    const ground = SITES[id]!.ground(true);
    for (const at of [300, 2100, 5200]) expect(Number.isFinite(ground.height(at, at, 5)), id).toBe(true);
  }
  expect(run).not.toHaveBeenCalled();
  run.mockRestore();
}, 120000);

it('lays the sand of a dune field out at the depth that the wind keeps', () => {
  const ground = SITES['dunes-transverse-air']!.ground(true) as unknown as { sand(x: number, y: number, fp: number): number };
  const start = REGIMES.transverse!.start();
  expect(ground.sand(700, 900, 4)).toBeCloseTo(total(start) / start.length, 3);
});

it('tells which kept fields a ground was made of, and takes them from another hand', () => {
  give('told', new Float32Array([7]));
  const make = vi.fn(() => new Float32Array([1]));
  const { made, fields } = madeOf(() => keep('told', make)[0]! + keep('own', make)[0]!);
  expect(made).toBe(8);
  expect(make).toHaveBeenCalledTimes(1);
  expect(fields.map(f => f.name)).toEqual(['told', 'own']);
});
