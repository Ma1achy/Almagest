import { expect, it } from 'vitest';
import { ItemIndex } from '../../../src/engine/items';
import { jobKey } from '../../../src/engine/jobs';
import { Residents } from '../../../src/engine/surface/residents';
import { tree, treeAt } from '../../../src/kinds/tree';
import { BANDS, device } from '../engine/stage';

const place: Parameters<typeof treeAt>[1] = { frame: 'w', offset: [1, 2, 3], turn: [0, 0, 0, 1] };

it('updates the resident slot when timber and leaf groups arrive', () => {
  const form = { species: 'oak', stand: 3, g: 10, as: { age: 0.45, seed: 6, crowd: 0 } };
  const item = treeAt(3, place, form, 1.1, 0.4, 2, 0.7, true);
  const grown = treeAt(3, place, form, 1.1, 0.4, 2, 0.7);
  const index = new ItemIndex();
  index.put({ frame: 'w', at: [0, 1, 2], level: 3 }, tree, [item]);
  const entry = [...index.all()][0]!;
  const residents = new Residents(device().dev, 1, () => 1);
  const first = residents.item(entry, 0n, BANDS, '')!;
  expect(first.pieces).toBe(2);
  const timber = tree.jobs!.wood1!.run(form);
  expect(residents.take(jobKey(tree, 'wood1', form), structuredClone(timber))).toBe(true);
  expect(residents.error(jobKey(tree, 'wood1', form))).toEqual(timber.error);
  const next = residents.item(entry, 0n, BANDS, '')!;
  expect(next.serial).not.toBe(first.serial);
  expect(entry.item).toEqual(grown);
  expect(entry.reachM).toBe(tree.reachM(grown));
  expect(next.pieces).toBe(grown.pieces!.length);
  expect(residents.item(entry, 0n, BANDS, '')).toBe(next);
});
