import { expect, it, vi } from 'vitest';
import { ItemIndex } from '../../../src/engine/items';
import { jobKey } from '../../../src/engine/jobs';
import { meshKey, packLevel, unpackLevel } from '../../../src/engine/surface/prebuilt';
import { Residents } from '../../../src/engine/surface/residents';
import { tree, treeAt } from '../../../src/kinds/tree';
import * as flora from '../../../src/makers/flora/grow';
import { BANDS, device } from './stage';

const place: Parameters<typeof treeAt>[1] = { frame: 'w', offset: [1, 2, 3], turn: [0, 0, 0, 1] };

it('keeps the same tree when its timber and leaf groups arrive', () => {
  const form = { species: 'oak', stand: 3, g: 10, as: { age: 0.45, seed: 6, crowd: 0 } };
  const item = treeAt(3, place, form, 1.1, 0.4, 2, 0.7, true);
  const grown = treeAt(3, place, form, 1.1, 0.4, 2, 0.7);
  expect(item.data.crown).toEqual(grown.data.crown);
  expect(item.pieces).toHaveLength(2);
  expect(grown.pieces!.length).toBeGreaterThan(2);
  const index = new ItemIndex();
  index.put({ frame: 'w', at: [0, 1, 2], level: 3 }, tree, [item]);
  const entry = [...index.all()][0]!;
  const residents = new Residents(device().dev, 1, () => 1);
  const first = residents.item(entry, 0n, BANDS, '')!;
  expect(first.pieces).toBe(2);
  const timber = tree.jobs!.wood1!.run(form);
  expect(residents.take(jobKey(tree, 'wood1', form), structuredClone(timber))).toBe(true);
  expect(timber.error!.lengthM).toBeGreaterThan(0);
  expect(residents.error(jobKey(tree, 'wood1', form))).toEqual(timber.error);
  const next = residents.item(entry, 0n, BANDS, '')!;
  expect(next.serial).not.toBe(first.serial);
  expect(entry.item).toEqual(grown);
  expect(entry.reachM).toBe(tree.reachM(grown));
  expect(next.pieces).toBe(grown.pieces!.length);
  expect(residents.item(entry, 0n, BANDS, '')).toBe(next);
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
