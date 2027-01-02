import { expect, it } from 'vitest';
import { bothVerdicts } from './both-verdicts-table.mjs';

it('sets the old and the new verdict of every program beside each other', () => {
  const size = (instructions, loops = 1) => ({ instructions, words: 1, loops });
  const list = { 'light-air tile': size(90, 9), 'ground corner': size(1), 'ground hit': size(70, 7), 'light-water tile': size(5), 'light-deep tile': size(5) };
  const counted = { ...list, 'ground hit': size(80, 7), 'light-more tile': size(40), 'light-most tile': size(99, 9) };
  const chrome = ['software adapter: google swiftshader', 'light-air tile 7/8 storage buffers 32000 ms', 'ground corner + hit 5/8 storage buffers 500 ms, its code still to be made at the first draw',
    'FAIL light-water tile 7/8 storage buffers refused after 4000 ms Error: closed', 'FAIL light-deep tile 7/8 storage buffers slow after 300000 ms Exceeded 300000 ms', 'light-more tile 2/8 storage buffers 20 ms', 'light-most tile 2/8 storage buffers 20 ms'].join('\n');
  const rows = bothVerdicts(chrome, counted, list);
  expect(rows.map(({ label, old, now, why }) => [label, old, now, why.join()])).toEqual([
    ['light-air tile', false, true, ''], ['ground corner + hit', true, false, 'hit larger than its list: instructions 70 to 80, 14.3 % more'],
    ['light-water tile', false, false, 'refused'], ['light-deep tile', false, false, 'slow'],
    ['light-more tile', true, true, 'tile not on the list yet'], ['light-most tile', true, false, 'tile new, and larger than all of its kind: instructions 90 to 99, 10.0 % more']]);
  expect(rows[1]).toMatchObject({ instructions: 80, loops: 7, ms: 500, kind: 'built' });
});
