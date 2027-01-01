import { expect, it } from 'vitest';
import { bothVerdicts } from './both-verdicts-table.mjs';

it('sets the old and the new verdict of every program beside each other', () => {
  const list = { 'light-air tile': { instructions: 90, loops: 9 }, 'ground corner': { instructions: 1, loops: 0 }, 'ground hit': { instructions: 70, loops: 7 } };
  const chrome = ['software adapter: google swiftshader', 'light-air tile 7/8 storage buffers 32000 ms', 'ground corner + hit 5/8 storage buffers 500 ms, its code still to be made at the first draw',
    'FAIL light-water tile 7/8 storage buffers refused after 4000 ms Error: closed', 'FAIL light-deep tile 7/8 storage buffers slow after 300000 ms Exceeded 300000 ms', 'light-more tile 2/8 storage buffers 20 ms'].join('\n');
  const rows = bothVerdicts(chrome, 'FAIL ground hit: 80 instructions, and the list has 70', list);
  expect(rows.map(({ label, old, now }) => [label, old, now])).toEqual([['light-air tile', false, true], ['ground corner + hit', true, false], ['light-water tile', false, false], ['light-deep tile', false, false], ['light-more tile', true, true]]);
  expect(rows[1]).toMatchObject({ instructions: 70, loops: 7, ms: 500, kind: 'built' });
});
