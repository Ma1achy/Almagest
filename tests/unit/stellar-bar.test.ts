import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { BAR_AREA, BAR_C, BAR_K, BAR_N, barPoint, barShape } from '../../src/makers/galaxy/physics/stellar-bar';

it('draws the bar from its own profile, normalised, with half the light inside .41 of its length', () => {
  const q = .37, n = 400, cell = (i: number) => (i + .5) / n;
  let sum = 0, uu = 0, vv = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const s = barShape(cell(i), q * cell(j), q);
    sum += s; uu += s * cell(i) ** 2; vv += s * (q * cell(j)) ** 2;
  }
  expect(4 * sum / n ** 2 * (1 - Math.exp(-BAR_K))).toBeCloseTo(BAR_AREA, 3);
  let u2 = 0, v2 = 0, inside = 0, mean = 0;
  const N = 40000;
  for (let i = 0; i < N; i++) {
    const [u, v] = barPoint((i + .5) / N, i * .6180339887 % 1, q);
    u2 += u * u; v2 += v * v; mean += u + v;
    inside += Number((Math.abs(u) ** BAR_C + Math.abs(v / q) ** BAR_C) ** (1 / BAR_C) < .4065);
  }
  expect(u2 / N / (uu / sum)).toBeCloseTo(1, 2);
  expect(v2 / N / (vv / sum)).toBeCloseTo(1, 2);
  expect(mean / N).toBeCloseTo(0, 2);
  expect(inside / N).toBeCloseTo(.5, 2);
  // The volume shader holds the same numbers.
  const wgsl = readFileSync('src/engine/volume/shaders/stellar-field.wgsl', 'utf8');
  for (const x of [BAR_C, BAR_K, 1 / (BAR_C * BAR_N), BAR_AREA, Math.exp(-BAR_K)])
    expect(wgsl).toContain(String(+x.toPrecision(x < .1 ? 3 : 6)).replace(/^0/, ''));
});
