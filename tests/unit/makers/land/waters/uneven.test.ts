import { expect, it } from 'vitest';
import { unpackHalf2 } from '../../../../../src/core/memory/f16';
import { shoreNoise } from '../../../../../src/makers/land/waters/shore/noise.twin';
import { shoreUneven, UNEVEN, UNEVEN_KNOTS, UNEVEN_M, UNEVEN_WAVES } from '../../../../../src/makers/land/waters/shore/uneven';

const KNOT_M = UNEVEN_M / UNEVEN_KNOTS, WAVES = 200;
// source: coast/breaking.rs surf, the patterns as the old law makes them, asked at the same distances along many more waves
const old = (kind: number) => Array.from({ length: WAVES }, (_, wave) => Float64Array.from({ length: UNEVEN_KNOTS }, (_, knot) =>
  UNEVEN[kind]!.reduce((sum, [lengthM, much], part) => sum + much * shoreNoise([knot * KNOT_M / lengthM, wave * 1.37 + 0.2, 0.3], 32 + 10 * kind + part), 0)));
const now = (kind: number) => Array.from({ length: UNEVEN_WAVES }, (_, wave) => Float64Array.from({ length: UNEVEN_KNOTS }, (_, knot) =>
  unpackHalf2(shoreUneven()[4 * (((kind >> 2) * UNEVEN_WAVES + wave) * UNEVEN_KNOTS + knot) + (kind & 3)]!)[0]));

function told(waves: Float64Array[]) {
  const mean = (f: (w: Float64Array, i: number) => number, to = UNEVEN_KNOTS) => { let sum = 0; for (const w of waves) for (let i = 0; i < to; i++) sum += f(w, i); return sum / waves.length / to; };
  const middle = mean((w, i) => w[i]!), square = mean((w, i) => (w[i]! - middle) ** 2);
  let knots = 1;
  while (knots < UNEVEN_KNOTS / 4 && mean((w, i) => (w[i]! - middle) * (w[i + knots]! - middle), UNEVEN_KNOTS - knots) > 0.5 * square) knots++;
  const steps = waves.flatMap(w => Array.from(w.subarray(1), (x, i) => Math.abs(x - w[i]!))).sort((a, b) => a - b);
  return { spread: Math.sqrt(square), togetherM: knots * KNOT_M, step: steps[Math.floor(0.999 * steps.length)]! };
}

// source: main, each number of the raggedness within a twentieth of the old one, so that a shore looks as broken as before though not at the same places
it.each([0, 1, 2, 3, 4, 5, 6])('is as uneven along a crest as the old law of the coast, kind %d', kind => {
  const a = told(old(kind)), b = told(now(kind));
  console.log(kind, 'spread', a.spread.toFixed(4), b.spread.toFixed(4), 'holds together', a.togetherM.toFixed(2), b.togetherM.toFixed(2), 'm, step', a.step.toFixed(4), b.step.toFixed(4));
  expect(Math.abs(b.spread / a.spread - 1)).toBeLessThan(0.05);
  expect(Math.abs(b.togetherM / a.togetherM - 1)).toBeLessThan(0.05 + KNOT_M / a.togetherM);
  expect(Math.abs(b.step / a.step - 1)).toBeLessThan(0.05);
}, 60_000);

it('joins where the crest begins anew', () => {
  for (const kind of UNEVEN.keys()) for (const w of now(kind)) {
    const inside = Math.max(...Array.from(w.subarray(1), (x, i) => Math.abs(x - w[i]!)));
    expect(Math.abs(w[0]! - w[UNEVEN_KNOTS - 1]!)).toBeLessThanOrEqual(1.2 * inside + 0.02);
  }
});
