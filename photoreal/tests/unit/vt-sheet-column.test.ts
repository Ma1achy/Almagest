// Sheet factorisation (BRICKS.md 4.2): the closed-form column of a step
// equals a 10^4-step quadrature of the reconstructed density.
import { describe, expect, test } from 'vitest';
import { VtTwin } from '../../src/photometric/volume/sample-twin';

const kernels = [
  ['sech2', VtTwin.sech2, VtTwin.sech2Cdf],
  ['gauss', VtTwin.gauss, VtTwin.gaussCdf],
  ['exp', VtTwin.expp, VtTwin.expCdf],
] as const;

function quad(f: (d: number) => number, a: number, b: number, n = 10000) {
  // Simpson on n intervals.
  const h = (b - a) / n;
  let s = f(a) + f(b);
  for (let i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * f(a + i * h);
  return s * h / 3;
}

describe('vt sheet column', () => {
  test.each(kernels)('%s: unit integral and CDF differences equal quadrature to 1e-5', (_n, pdf, cdf) => {
    for (const h of [0.004, 0.02, 0.1]) {
      expect(cdf(50 * h, h) - cdf(-50 * h, h)).toBeCloseTo(1, 6);
      for (const [a, b] of [[-3, 2], [0.1, 0.4], [-0.05, 0.05], [1.5, 6], [-8, -0.2]] as const) {
        const q = quad(d => pdf(d, h), a * h, b * h);
        const c = cdf(b * h, h) - cdf(a * h, h);
        expect(Math.abs(c - q)).toBeLessThanOrEqual(1e-5 * Math.max(q, 1e-3));
      }
    }
  });
  test('a slanted step through a layer: closed form over |dd/dt| equals the path quadrature', () => {
    // d(t) = d0 + s t along a ray crossing the sheet at slope s (dd per unit length).
    for (const [d0, s, len] of [[-0.3, 0.2, 3], [0.05, -0.01, 10], [-0.02, 0.5, 0.1]] as const) {
      const h = 0.02;
      for (const [, pdf, cdf] of kernels) {
        const q = quad(t => pdf(d0 + s * t, h), 0, len);
        const c = (cdf(d0 + s * len, h) - cdf(d0, h)) / s;
        expect(Math.abs(c - q)).toBeLessThanOrEqual(1e-5 * Math.max(q, 1e-3));
      }
    }
  });
});
