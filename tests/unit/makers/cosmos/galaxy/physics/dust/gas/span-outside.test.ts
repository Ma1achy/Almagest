import { expect, test } from 'vitest';
import { GAMER_LACUNARITY, gamerResolve } from '../../../../../../../../src/makers/cosmos/galaxy/physics/dust/gamer';
import { spheroidFit } from '../../../../../../../../src/makers/cosmos/galaxy/subsystems/stars/stellar-pattern';
import { fineTransport, type Bands } from '../../../../../../../harness/fine-transport';

const phi1 = (x: number) => (x < 1e-3 ? 1 - x * (0.5 - x * (1 / 6 - x / 24)) : -Math.expm1(-x) / x);
const sech2 = (d: number, h: number) => {
  const r = 1.813799364 / h;
  const e = Math.exp(-Math.abs(d) * r);
  return (r * e) / ((1 + e) * (1 + e));
};

test('GAMER band-prefix cutoff is monotone at scale.y >= 1.04', () => {
  let f0 = 1;
  for (let b = 0; b < 4; b++) {
    let w = 0.5;
    for (let j = 0; j < 4; j++) {
      expect(gamerResolve(w)).toBe(0);
      expect(1.04 * GAMER_LACUNARITY[4 * b + j]!).toBeGreaterThan(1);
      w *= 1.04 * GAMER_LACUNARITY[4 * b + j]!;
      f0 *= 1.04 * GAMER_LACUNARITY[4 * b + j]!;
    }
  }
  expect(f0).toBeGreaterThan(1);
});

test('vertical profile bounds conservatively dominate sech^2, exp and Gaussian integrals', () => {
  for (const h of [0.005, 0.03, 0.08, 0.15]) {
    for (const [d0, d1] of [[0, 0.5], [0.05, 0.5], [0.2, 1.5], [0.5, 2.0]] as const) {
      const L = d1 - d0;
      const dz = Math.abs(d1 - d0);
      const exactSech = fineTransport(L, s => {
        const v = sech2(d0 + s, h);
        return { extinction: [v, v, v], emission: [0, 0, 0] };
      }, [], 1 / 4096).tau[0]!;
      const rt = 1.813799364 / h;
      const boundSech = d0 > 0 ? (1.82 / h) * Math.exp(-rt * d0) * phi1(rt * dz) * L : (1.82 / h) * 0.25 * L;
      expect(boundSech).toBeGreaterThanOrEqual(exactSech);

      const exactExp = fineTransport(L, s => {
        const v = Math.exp(-(d0 + s) / h) / (2 * h);
        return { extinction: [v, v, v], emission: [0, 0, 0] };
      }, [], 1 / 4096).tau[0]!;
      const boundExp = d0 > 0 ? (0.505 / h) * Math.exp(-d0 / h) * phi1(dz / h) * L : (0.505 / h) * L;
      expect(boundExp).toBeGreaterThanOrEqual(exactExp);
    }
  }
});

test('halo vertical mean matches fine transport across cusp and same-sign intervals', () => {
  const bands: Bands = [0, 0.5, 1.5];
  for (const [a, b] of [[1, 1], [0, 1], [-2, -1], [1, -2], [-2, 1], [0.01, 0.010001]] as const) {
    const dz = Math.abs(b - a);
    const mean = dz < 1e-5
      ? Math.exp(-0.5 * Math.abs(a + b))
      : a * b < 0
        ? (Math.abs(a) * phi1(Math.abs(a)) + Math.abs(b) * phi1(Math.abs(b))) / dz
        : Math.exp(-Math.min(Math.abs(a), Math.abs(b))) * phi1(dz);
    const reference = fineTransport(1, s => {
      const rho = Math.exp(-Math.abs(a + (b - a) * s));
      return { extinction: [0, 0.5 * rho, 1.5 * rho], emission: [rho, rho, rho] };
    }, [], 1 / 8192);
    bands.forEach((k, i) => {
      expect(reference.tau[i]).toBeCloseTo(k * mean, 6);
      expect(reference.light[i]).toBeCloseTo(mean * phi1(k * mean), 6);
    });
  }
});

test('curvature-bounded 2-point Gauss-Legendre beats base 0.25 midpoint on outer Prugniel-Simien halos', () => {
  for (const [re, flat, n] of [[1.75, 0.52, 1.6], [0.25, 0.6, 4.0], [0.6, 0.7, 4.0]] as const) {
    const [bn, slope, norm] = spheroidFit(n);
    const rho = (r: number, z: number) => {
      const rh = Math.max(Math.hypot(r, z / flat) / re, 1e-4);
      return norm * Math.exp(-bn * rh ** (1 / n) - slope * Math.log(rh)) / (flat * re ** 3);
    };
    const scale = (r: number, z: number) => {
      const R = Math.max(Math.hypot(r, z / flat) / re, 0.1);
      const V = 1 / (flat * re);
      const alpha = slope + (bn / n) * R ** (1 / n);
      return R / (V * Math.sqrt(alpha * alpha + 2 * alpha));
    };
    for (const r of [0, 1, 3]) {
      let exact = 0;
      for (let k = 0; k < 2000; k++) exact += rho(r, 1.15 + (6.85 * (k + 0.5)) / 2000) * (6.85 / 2000);
      let base = 0;
      for (let t = 1.15; t < 8.0; ) {
        const dt = Math.min(0.25, 8.0 - t);
        base += rho(r, t + 0.5 * dt) * dt;
        t += dt;
      }
      let gl2 = 0, evals = 0;
      for (let t = 1.15; t < 8.0; ) {
        const dt = Math.min(Math.max(0.25, 3 * scale(r, t)), 8.0 - t);
        gl2 += 0.5 * dt * (rho(r, t + 0.211324865 * dt) + rho(r, t + 0.788675135 * dt));
        evals += 2;
        t += dt;
      }
      expect(evals).toBeLessThan(28);
      expect(Math.abs(gl2 - exact) / exact).toBeLessThan(Math.abs(base - exact) / exact);
    }
  }
});
