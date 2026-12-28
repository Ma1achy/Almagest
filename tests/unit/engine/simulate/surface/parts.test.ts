import { expect, it, vi } from 'vitest';
import { meshKey, packLevel, unpackLevel } from '../../../../../src/engine/run/surface/prebuilt';
import { tree } from '../../../../../src/kinds/life/tree/world';
import { treeAt } from '../../../../../src/engine/simulate/life/tree/record';
import * as flora from '../../../../../src/makers/life/flora/grow';

const place: Parameters<typeof treeAt>[1] = { frame: 'w', offset: [1, 2, 3], turn: [0, 0, 0, 1] };

it('keeps the same tree when its timber and leaf groups arrive', () => {
  const form = { species: 'oak', stand: 3, g: 10, as: { age: 0.45, seed: 6, crowd: 0 } };
  const item = treeAt(3, place, form, 1.1, 0.4, 2, 0.7, true);
  const grown = treeAt(3, place, form, 1.1, 0.4, 2, 0.7);
  expect(item.data.crown).toEqual(grown.data.crown);
  expect(item.pieces).toHaveLength(2);
  expect(grown.pieces!.length).toBeGreaterThan(2);
  const timber = tree.jobs!.wood1!.run(form);
  expect(timber.error!.lengthM).toBeGreaterThan(0);
  expect(tree.refine!(item, timber.parts!)).toEqual(grown);
});

it('grows a deferred form once and shares its measured timber with the crown and prepared levels', () => {
  const grow = vi.spyOn(flora, 'grow'), wood = vi.spyOn(flora, 'wood');
  try {
    const form = { species: 'oak', stand: 2, g: 10, as: { age: .4, seed: 9, crowd: .5 } };
    const item = treeAt(3, place, form, 1, .4, 0, 1, true);
    expect(grow).not.toHaveBeenCalled();
    const run = (name: string) => tree.jobs![name]!.run(structuredClone(form));
    const crown = run('crown1'), far = run('wood1'), near = run('wood7');
    expect(crown.error!.lengthM).toBeGreaterThan(0);
    expect(near.error!.lengthM).toBe(0);
    expect(near.parts).toBeDefined();
    expect(far.parts).toBe(near.parts);
    const key = meshKey(tree, 'wood7', form);
    const prepared = unpackLevel(key, packLevel(key, near))!;
    expect(prepared.parts).toEqual(near.parts);
    expect(tree.refine!(item, prepared.parts!)).toEqual(treeAt(3, place, form, 1, .4));
    expect(grow).toHaveBeenCalledTimes(1);
    expect(wood).toHaveBeenCalledTimes(2);
  } finally {
    grow.mockRestore();
    wood.mockRestore();
  }
});
