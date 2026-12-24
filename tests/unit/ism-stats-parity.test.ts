import { describe, expect, it } from 'vitest';
import expected from './ism-stats-parity.json';
import {
  deltaVariance, fitSlope, holes, minkowski, orientation, parityMap, pdfStats, powerStats, shellSpectrum, std,
  type Map2,
} from './ism-stats';

// Python writes the expectations: tools/ism-distill/parity.py. Regenerate
// both sides together when a definition changes.
const close = (a: number, b: number | null, rel = 1e-6) => {
  if (b === null) return expect(Number.isFinite(a)).toBe(false);
  expect(Math.abs(a - b)).toBeLessThanOrEqual(rel * Math.max(1e-6, Math.abs(b)));
};
const all = (a: Record<string, number> | number[], b: Record<string, number | null> | (number | null)[]) => {
  for (const [k, v] of Object.entries(b)) close((a as Record<string, number>)[k]!, v as number | null);
};

describe('ISM statistics match the Python harness', () => {
  for (const c of expected.cases) {
    const { nx, ny, waves, seed } = c.case;
    describe(`${nx}x${ny} seed ${seed}`, () => {
      const a = parityMap(nx, ny, waves, seed);
      it('builds the same fixture', () => close(a.data.reduce((p, v) => p + v, 0), c.checksum, 1e-12));
      it('S1 PDF', () => all(pdfStats(a), c.pdf));
      it('S2 spectrum', () => all(powerStats(a), c.power));
      it('S3 Δ-variance', () => {
        const d = deltaVariance(a);
        all(d.lags, c.dvar.lags);
        all(d.dvar, c.dvar.dvar);
        close(d.slope, c.dvar.slope);
        close(d.peak_lag, c.dvar.peak_lag);
      });
      it('S5 Minkowski', () => {
        const m = minkowski(a);
        for (const k of ['v0', 'v1', 'v2'] as const) all(m[k], c.minkowski[k]);
        close(m.lam, c.minkowski.lam);
        close(m.v2_asym, c.minkowski.v2_asym);
        close(m.v2_dev, c.minkowski.v2_dev);
      });
      it('S6 orientation', () => all(orientation(a, 2, 20), c.orientation));
      it('S8 holes', () => all(holes(a), c.holes));
    });
  }
});

// T0-ref in TS: exact fixtures, statistics to 1 % of their analytic values.
describe('T0-ref', () => {
  // A sum of single-mode waves, one per shell, with E(k) = k^-beta exactly.
  const n = 128, beta = 2.8;
  const field = (() => {
    const d = new Float64Array(n * n);
    for (let k = 1; k < n / 2; k++) {
      const amp = Math.sqrt(2 * k ** -beta);
      const ph = 2 * Math.PI * ((k * 0.618034) % 1);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++)
        d[y * n + x] = d[y * n + x]! + amp * Math.cos(2 * Math.PI * k * (k % 2 ? x : y) / n + ph);
    }
    const s = std(d);
    return { data: d.map(v => v / s), nx: n, ny: n } as Map2;
  })();
  it('recovers sigma of ln N', () => {
    const a = { ...field, data: field.data.map(v => Math.exp(0.45 * v)) };
    expect(Math.abs(pdfStats(a).sigma_s - 0.45)).toBeLessThan(0.0045);
  });
  it('recovers the power slope', () => {
    const { kb, E } = shellSpectrum(field);
    const r = kb.map(k => k >= 4 && k <= 32);
    const slope = fitSlope(kb.filter((_, i) => r[i]), E.filter((_, i) => r[i]));
    expect(Math.abs(slope + beta)).toBeLessThan(0.01 * beta);
  });
  it('recovers b from a lognormal density', () => {
    // Exact lognormal quantiles: sigma_rho = sqrt(exp(sigma_s^2) - 1); b = sigma_rho / Ms.
    const m = 20000, ss = 1, ms = 5;
    const inv = (p: number): number => {
      // Acklam's inverse normal CDF (relative error < 1.2e-9).
      const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
      const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
      const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
      const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
      const lo = 0.02425;
      if (p < lo) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0]! * q + c[1]!) * q + c[2]!) * q + c[3]!) * q + c[4]!) * q + c[5]!) / ((((d[0]! * q + d[1]!) * q + d[2]!) * q + d[3]!) * q + 1); }
      if (p > 1 - lo) return -inv(1 - p);
      const q = p - 0.5, r = q * q;
      return (((((a[0]! * r + a[1]!) * r + a[2]!) * r + a[3]!) * r + a[4]!) * r + a[5]!) * q / (((((b[0]! * r + b[1]!) * r + b[2]!) * r + b[3]!) * r + b[4]!) * r + 1);
    };
    const rho = Float64Array.from({ length: m }, (_, i) => Math.exp(ss * inv((i + 0.5) / m)));
    const mu = rho.reduce((p, v) => p + v, 0) / m;
    const b = std(rho.map(v => v / mu)) / ms, want = Math.sqrt(Math.expm1(ss * ss)) / ms;
    expect(Math.abs(b - want)).toBeLessThan(0.01 * want);
    expect(Math.abs(pdfStats({ data: rho, nx: m, ny: 1 }).sigma_s - ss)).toBeLessThan(0.01);
  });
});
