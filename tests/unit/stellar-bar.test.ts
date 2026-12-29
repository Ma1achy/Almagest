import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { BAR_AREA, BAR_C, BAR_K, barPoint, barShape } from '../../src/photometric/physics/stellar-bar';

it('draws the bar from its own profile, normalised, with its light toward the middle', () => {
  const q = .37, n = 400, cell = (i: number) => (i + .5) / n;
  let sum = 0, uu = 0, vv = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const s = barShape(cell(i), q * cell(j), q);
    sum += s; uu += s * cell(i) ** 2; vv += s * (q * cell(j)) ** 2;
  }
  // A thin bar and the lens inside it, of unit light together (over the grid's stretched cells).
  expect(4 * q * sum / n ** 2).toBeGreaterThan(.97);
  let u2 = 0, v2 = 0, inside = 0, mean = 0;
  const N = 40000;
  for (let i = 0; i < N; i++) {
    const [u, v] = barPoint((i + .5) / N, i * .6180339887 % 1, q);
    u2 += u * u; v2 += v * v; mean += u + v;
    inside += Number((Math.abs(u) ** BAR_C + Math.abs(v / q) ** BAR_C) ** (1 / BAR_C) < .4065);
  }
  // The lens is rounder than the bar, so a little of it lies outside the grid's box across the bar.
  expect(u2 / N / (uu / sum)).toBeCloseTo(1, 1);
  expect(v2 / N / (vv / sum)).toBeGreaterThan(.95);
  expect(mean / N).toBeCloseTo(0, 2);
  // Of the thin bar's light half lies inside .41 of the length (its law's own), of the lens more.
  expect(inside / N).toBeGreaterThan(.45); expect(inside / N).toBeLessThan(.72);
  // The volume shader holds the same numbers (galaxy-shape.test.ts holds the whole law).
  const wgsl = readFileSync('src/shaders/photometric/stellar-field.wgsl', 'utf8');
  for (const x of [BAR_C, BAR_K, BAR_AREA, Math.exp(-BAR_K)])
    expect(wgsl).toContain(String(+x.toPrecision(x < .1 ? 3 : 6)).replace(/^0/, ''));
});
