import { expect, test } from 'vitest';
import { cellColumn, fineTransport, type Bands } from '../../../../harness/fine-transport';

const zero: Bands = [0, 0, 0];
test('fine transport integrates a mixed slab, including a transparent band', () => {
  const extinction: Bands = [0, 1e-12, 0.75];
  for (const step of [0.25, 1, 4]) {
    const { light, tau } = fineTransport(10, () => ({ extinction, emission: [1, 2, 3] }), [], step);
    expect(light[0]).toBeCloseTo(10, 12);
    expect(light[1]).toBeCloseTo(20 - 1e-10, 12);
    expect(light[2]).toBeCloseTo(4 * (1 - Math.exp(-7.5)), 12);
    expect(tau[2]).toBeCloseTo(7.5, 12);
  }
});

test('a cloud splits an emitting step at its physical depth and leaves nearer sources alone', () => {
  const white: Bands = [1, 1, 1];
  const { light, tau } = fineTransport(1, () => ({ extinction: zero, emission: white }), [
    { pc: 0.75, tau: zero, emission: white },
    { pc: 0.2, tau: white, emission: zero },
    { pc: 0.2, tau: zero, emission: white },
  ]);
  expect(tau).toEqual(white);
  expect(light[0]).toBeCloseTo(1.2 + 1.8 / Math.E, 13);
});

test('midpoint transport converges for a source behind a density gradient', () => {
  // source: k(s) = 2s/L², integrated optical depth (s/L)² for j(s) = 1
  const truth = 10 * 0.746824132812427; // source: integral of exp(−x²) from 0 to 1
  const error = (ds: number) => Math.abs(truth - fineTransport(10, s => ({
    extinction: [s / 50, 0, 0], emission: [1, 0, 0],
  }), [], ds).light[0]!);
  expect(error(0.5)).toBeLessThan(error(1) * 0.26);
  expect(error(0.25)).toBeLessThan(error(0.5) * 0.26);
});

test('single-cell columns agree with integrated coefficients in both directions', () => {
  const chords: [Bands, Bands][] = [
    [zero, [1, 1, 1]],
    [[0, 0.999999, 0.7], [1, 1, 0.2]],
    [[0.15, 0.33, 0.2], [0.9, 0.79, 0.4]],
    [[1, 0.6, 0], [1, 0.6, 1]],
    [zero, zero],
  ];
  for (const [a, b] of chords) {
    const [x, y, z] = a, dx = b[0] - x, dy = b[1] - y, dz = b[2] - z;
    const len = Math.hypot(dx, dy, dz);
    const xyz = x * y * z + (dx * y * z + x * dy * z + x * y * dz) / 2
      + (dx * dy * z + dx * y * dz + x * dy * dz) / 3 + dx * dy * dz / 4;
    const cases: [(p: Bands) => number, number][] = [
      [() => 7, 7],
      [p => p[0] + 2 * p[1] - p[2], x + 2 * y - z + (dx + 2 * dy - dz) / 2],
      [p => p[0] * p[1] * p[2], xyz],
    ];
    for (const [density, average] of cases) {
      expect(cellColumn(a, b, density)).toBeCloseTo(len * average, 12);
      expect(cellColumn(b, a, density)).toBeCloseTo(len * average, 12);
    }
  }
});
