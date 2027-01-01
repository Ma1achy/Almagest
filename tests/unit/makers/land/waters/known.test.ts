import { expect, it } from 'vitest';
import { KNOT_M, KNOTS, knownWaves, waveRow } from '../../../../../src/makers/land/waters/shore/known';
import { SHORE_NODES } from '../../../../../src/makers/land/waters/shore/frame';
import { shoreLate, shoreSize } from '../../../../../src/makers/land/waters/shore/noise.twin';
import { SHORE_ROWS } from '../../../../../src/makers/land/waters/shore/solve';

const SEED = 1, rows = new Float32Array(4 * SHORE_ROWS * SHORE_NODES ** 2);
for (let i = 0; i < SHORE_NODES ** 2; i++) rows[4 * SHORE_ROWS * i] = i % SHORE_NODES * 0.6 - 20;
const map = { rows, periodS: 9, way: [-0.97, 0.24], frame: { atM: [1005.1, 1991.1] } } as const;
const ask = (known: ReturnType<typeof knownWaves>, n: number, crestM: number) => {
  const at = crestM / KNOT_M, knot = Math.floor(at), row = 4 * (waveRow(n, known.waves) * KNOTS + knot - known.firstKnot), f = at - knot;
  return [0, 1].map(k => known.data[row + k]! * (1 - f) + known.data[row + 2 + k]! * f) as [number, number];
};

it('says of every wave over the square what the law says, to less than a hundredth of a wave', () => {
  const known = knownWaves(map, SEED, 117), middleM = (known.firstKnot + KNOTS / 2) * KNOT_M;
  let size = 0, late = 0;
  for (let n = 117 + known.ahead; n > 117 + known.ahead - known.waves; n--) for (let m = -280; m < 280; m += 3.7) {
    const [z, l] = ask(known, n, middleM + m);
    size = Math.max(size, Math.abs(z - shoreSize(SEED, n, middleM + m)));
    late = Math.max(late, Math.abs(l - shoreLate(SEED, n, middleM + m)));
  }
  console.log(known.waves, 'waves, size differs by', size.toFixed(4), 'lateness by', late.toFixed(5), 'of a period');
  expect(size).toBeLessThan(0.03);
  expect(late).toBeLessThan(0.003);
});

it('is the same whether it grew wave by wave or was made at once, over the count that begins anew too', () => {
  for (const [from, to] of [[40, 47], [40, 400], [2 ** 15 - 1, 0]] as const) {
    let grown = knownWaves(map, SEED, from);
    for (let n = from; n !== to && Math.abs(to - from) < 20; n++) grown = knownWaves(map, SEED, n + 1, grown);
    expect(knownWaves(map, SEED, to, grown).data).toEqual(knownWaves(map, SEED, to).data);
  }
});
