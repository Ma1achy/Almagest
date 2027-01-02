import { expect, it } from 'vitest';
import { tellWaits, waited, waitsFor, watchWaits } from '../../../../src/core/tape/waits';

it('keeps what was waited for from the start of a watch, also what failed and what still waits', async () => {
  await waited('before', Promise.resolve(1));
  waitsFor('before too', true);
  expect(tellWaits()).toEqual([]);
  watchWaits();
  expect(await waited('a', Promise.resolve(2))).toBe(2);
  await expect(waited('b', Promise.reject(Error('no')))).rejects.toThrow('no');
  waitsFor('c', true);
  waitsFor('c', true);
  waitsFor('c', false);
  waitsFor('d', true);
  waitsFor('e', false);
  const told = tellWaits();
  expect(told.map(({ what, toMs }) => [what, toMs !== undefined])).toEqual([['a', true], ['b', true], ['c', true], ['d', false]]);
  expect(told.every(({ fromMs, toMs }) => fromMs >= 0 && (toMs === undefined || toMs >= fromMs))).toBe(true);
});

it('gives an answer of an older watch no place in the new one', async () => {
  watchWaits();
  let done = () => {};
  const old = waited('old', new Promise<void>(resolve => { done = resolve; }));
  watchWaits();
  done();
  await old;
  expect(tellWaits()).toEqual([]);
});
