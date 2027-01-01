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

it('refuses a program that grew or is new, and lets the list only shrink', () => {
  const size = (instructions, words) => ({ instructions, words }), known = { grown: size(10, 5), wider: size(10, 5), less: size(10, 5), gone: size(1, 1) }, now = { grown: size(11, 5), wider: size(9, 6), less: size(8, 5), new: size(3, 0) };
  expect(judged(known, now)).toEqual({ larger: ['grown', 'wider'], fresh: ['new'], smaller: ['less'], next: { grown: size(10, 5), wider: size(10, 5), less: size(8, 5), new: size(3, 0) } });
});
