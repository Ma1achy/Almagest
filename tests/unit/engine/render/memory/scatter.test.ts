import { expect, it } from 'vitest';
import { COPY_BYTES, MOST_A_PICTURE_BYTES } from '../../../../../src/engine/render/memory/room';
import { Scatter, joinedMoves, pieceWords, scatterCode } from '../../../../../src/engine/render/memory/scatter.gpu';
import { able, drawNative } from '../../../helpers/native';

it('makes one of moves that go on from one another, and parts long ones', () => {
  const moves = [{ from: 0, to: 64, bytes: 16 }, { from: 16, to: 80, bytes: 1040 }, { from: 1056, to: 4096, bytes: 4 }, { from: 1060, to: 5000, bytes: 0 }];
  expect(joinedMoves(moves)).toEqual([{ from: 0, to: 64, bytes: 1056 }, { from: 1056, to: 4096, bytes: 4 }]);
  expect([...pieceWords(joinedMoves(moves))]).toEqual([0, 16, 256, 0, 256, 272, 8, 0, 264, 1024, 1, 0]);
});

it.runIf(able)('lays scattered rows in their places with one pass, and touches nothing between them', () => {
  const given = Uint32Array.from({ length: 4_000 }, (_, i) => i + 1), table = new Uint32Array(6_000).fill(7), moves: { from: number; to: number; bytes: number }[] = [];
  for (let from = 0, to = 5, n = 0; from < given.length; n++) {
    const words = Math.min(given.length - from, 1 + n * 97 % 700);
    moves.push({ from: 4 * from, to: 4 * to, bytes: 4 * words });
    from += words;
    to += words + 1 + n % 13;
  }
  const truth = table.slice();
  for (const { from, to, bytes } of moves) truth.set(given.subarray(from / 4, (from + bytes) / 4), to / 4);
  const pieces = pieceWords(joinedMoves(moves)), code = scatterCode.replace('@workgroup_size(PIECE_WORDS) fn scatterWords(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) word: u32) {',
    '@workgroup_size(1) fn scatterWords(@builtin(global_invocation_id) id: vec3u) {\n  let word = id.x;\n  let group = id.yz;');
  const out = drawNative(code, [given, table, pieces], [256, pieces.length / 4], 1, 1);
  expect(new Uint32Array(out.buffer, out.byteOffset, out.length)).toEqual(truth);
});

it('takes in 8 MB a picture until the chip has told its time, then what it lays in 8 ms', () => {
  const MB = 1 << 20, scatter = new Scatter({} as GPUDevice);
  expect(scatter.mostBytes).toBe(8 * MB);
  scatter.took(2, 4 * MB);
  expect(scatter.mostBytes).toBeCloseTo(16 * MB);
  scatter.took(8, 4 * MB);
  expect(scatter.mostBytes).toBeCloseTo(8 * MB);
  scatter.took(400, 4 * MB);
  expect(scatter.mostBytes).toBe(COPY_BYTES);
  const quick = new Scatter({} as GPUDevice);
  quick.took(.01, 4 * MB);
  expect(quick.mostBytes).toBe(MOST_A_PICTURE_BYTES);
});
