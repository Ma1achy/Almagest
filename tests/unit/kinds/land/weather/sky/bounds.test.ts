import { expect, it } from 'vitest';
import { able, drawNative } from '../../../../helpers/native';
import { COLUMN, pageWords } from '../../../../../../src/kinds/land/weather/columns/pages';
import { mapCodes, RIM } from '../../../../../../src/kinds/land/weather/columns/windows';

const size = 8, wide = size + 2 * RIM;
const page = new Float32Array(pageWords({ c: [1, 0, 0], half: 4, radiusKm: 6371, size, hours: 48 }));
const tile = Uint32Array.of(0, 0, wide, 0, 0, 0, 0, 0);
const code = mapCodes()['cloud-finish'];
const header = code.slice(0, code.indexOf('@compute'));

it.skipIf(!able)('takes bounds from the stored heights, including rain down to ground', () => {
  const words = new Uint32Array(size * size * 8), empty = new Float32Array();
  words[0] = 0x40003c00;
  words[1] = 0x48004400;
  words[2] = 0x00ff00ff;
  words[4] = 0x02000000;
  words[7] = 0x000d0000;
  const blocks = header + code.slice(code.lastIndexOf('@compute'));
  const spans = drawNative(blocks, [page, tile, empty, empty, words, new Float32Array(8)], [1, 1], 1);
  expect([...spans]).toEqual([1, 2, 0, 4, 11, 11, Math.fround(20.4), Math.fround(20.4)]);
});

it.skipIf(!able)('spreads only one cell in a turn even when neighbours run first', () => {
  const coverage = new Uint32Array(wide * wide * 2), cols = new Float32Array(wide * wide * COLUMN);
  const first = (RIM + 3) * wide + RIM + 2;
  coverage.set([1, 1], first * 2);
  cols.set([1, 2, 1], first * COLUMN);
  const spread = header + code.slice(code.lastIndexOf('@compute', code.indexOf('fn spread')), code.indexOf('const NONE'));
  const mask = drawNative(spread, [page, tile, cols, coverage], [wide, wide], 1);
  expect([...new Uint32Array(mask.buffer).slice(2 * first, 2 * first + 6)]).toEqual([1, 1, 1, 0, 0, 0]);
});

it.skipIf(!able)('rounds halfway cloud heights and signed shear away from zero like the weather core', () => {
  const cols = new Float32Array(wide ** 2 * COLUMN);
  const offset = (RIM * wide + RIM) * COLUMN;
  // source: IEEE 754 binary16, halfway from 1 to its successor and halfway to the first subnormal.
  cols.set([1 + 2 ** -11, 2 ** -25], offset);
  cols.set([-1 - 2 ** -11, -(2 ** -25)], offset + 20);
  const finish = header + code.slice(code.indexOf('const NONE'), code.lastIndexOf('@compute'));
  const words = drawNative(finish, [page, tile, cols, new Uint32Array(), new Uint32Array(size * size * 8)], [size, size], 1);
  const packed = new Uint32Array(words.buffer);
  expect([packed[0], packed[6]]).toEqual([0x00013c01, 0x8001bc01]);
});
