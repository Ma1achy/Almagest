import { expect, it } from 'vitest';
import { judged, laidOut, mostLaid } from './laid-out-count.mjs';

const op = (code, ...words) => [((words.length + 1) << 16) | code, ...words], text = word => [...new Uint32Array(Uint8Array.from([...Buffer.from(word), ...Array(4 - word.length % 4).fill(0)]).buffer)];
// source: SPIR-V 1.6 specification 3.42: a law of two sums over a table of 16 words, asked three times by a walk that the entry asks twice
const binary = Buffer.from(Uint32Array.from([0x07230203, 0x10600, 0, 99, 0,
  ...op(15, 5, 30, ...text('main')), ...op(5, 10, ...text('law')), ...op(5, 20, ...text('walk')),
  ...op(22, 1, 32), ...op(21, 2, 32, 0), ...op(43, 2, 3, 16), ...op(28, 4, 1, 3), ...op(32, 5, 7, 4),
  ...op(54, 1, 10, 0, 6), ...op(59, 5, 11, 7), ...op(8, 1, 1, 1), ...op(129, 1, 12, 13, 13), ...op(129, 1, 14, 12, 12), ...op(254, 14), ...op(56),
  ...op(54, 1, 20, 0, 6), ...op(57, 1, 21, 10), ...op(57, 1, 22, 10), ...op(57, 1, 23, 10), ...op(56),
  ...op(54, 1, 30, 0, 6), ...op(57, 1, 31, 20), ...op(57, 1, 32, 20), ...op(56)]).buffer);

it('counts every call as often as it is laid out, with the words of its own variables, and no marks of lines', () => {
  const [program] = laidOut(binary);
  expect(program).toMatchObject({ entry: 'main', instructions: 2 + 2 * (3 + 3 * 4), words: 2 * 3 * 16 });
  expect(program.laid.find(({ name }) => name === 'law')).toEqual({ name: 'law', times: 6, each: 4 });
  expect(mostLaid(program)).toBe('law, 6 times 4 instructions');
});

it('counts a loop as often as it is laid out', () => {
  const looped = Buffer.from(Uint32Array.from([0x07230203, 0x10600, 0, 99, 0, ...op(15, 5, 30, ...text('main')), ...op(22, 1, 32),
    ...op(54, 1, 10, 0, 6), ...op(246, 15, 16, 0), ...op(56), ...op(54, 1, 30, 0, 6), ...op(246, 17, 18, 0), ...op(57, 1, 31, 10), ...op(57, 1, 32, 10), ...op(56)]).buffer);
  expect(laidOut(looped)[0]).toMatchObject({ loops: 3, instructions: 5 });
});

const size = (instructions, words = 0, loops = 0) => ({ instructions, words, loops });

it('refuses a program that grew by instructions, words or loops, and lets the list only shrink', () => {
  const known = { 'a-grown x': size(10, 5, 2), 'a-wider x': size(10, 5, 2), 'a-looped x': size(10, 5, 2), 'a-less x': size(10, 5, 2), 'a-gone x': size(1, 1, 1) };
  const now = { 'a-grown x': size(11, 5, 2), 'a-wider x': size(9, 6, 2), 'a-looped x': size(9, 5, 3), 'a-less x': size(8, 5, 2) };
  const { larger, smaller, next } = judged(known, now);
  expect(larger).toEqual(['a-grown x', 'a-wider x', 'a-looped x']);
  expect(smaller).toEqual(['a-less x']);
  expect(next).toEqual({ 'a-grown x': size(10, 5, 2), 'a-wider x': size(10, 5, 2), 'a-looped x': size(10, 5, 2), 'a-less x': size(8, 5, 2) });
});

it('gives a new program the limit of the largest of its kind, never one of its own', () => {
  const known = { 'light-air tile': size(100, 9, 4), 'light-water tile': size(60, 12, 3), 'ground-air tile': size(900, 90, 90) };
  const { above, within, alone, next } = judged(known, { ...known, 'light-new tile': size(90, 2, 1), 'light-great tile': size(101, 2, 1), 'moon tile': size(5) });
  expect([within, above, alone]).toEqual([['light-new tile'], ['light-great tile'], ['moon tile']]);
  expect(next['light-new tile']).toEqual(size(100, 12, 4));
  expect(next).not.toHaveProperty('light-great tile');
  expect(next['moon tile']).toEqual(size(5));
});
