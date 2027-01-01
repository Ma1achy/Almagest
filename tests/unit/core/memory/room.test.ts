import { expect, it } from 'vitest';
import { giveUp } from '../../../../src/core/memory/room';

const things = [{ name: 'new', bytes: 4, wanted: 9 }, { name: 'old', bytes: 4, wanted: 2 }, { name: 'first', bytes: 4, rank: -1, wanted: 8 }, { name: 'older', bytes: 4, wanted: 1 }];
const names = (neededBytes: number) => { const gone = giveUp(things, neededBytes); return gone.ok ? gone.value.map(({ name }) => name) : gone.error; };

it('gives up no more than is needed, the lowest rank first and in it the longest unwanted', () => {
  expect(names(0)).toEqual([]);
  expect(names(3)).toEqual(['first']);
  expect(names(9)).toEqual(['first', 'older', 'old']);
});
it('says what it found when all of it is not enough', () => { expect(names(17)).toEqual({ kind: 'no-room', neededBytes: 17, foundBytes: 16 }); });
