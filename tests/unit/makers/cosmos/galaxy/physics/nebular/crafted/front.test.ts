import { describe, expect, it } from 'vitest';
import { craftGas } from '../../../../../../../../src/makers/cosmos/galaxy/physics/nebular/crafted/index';
import { buildCraftMap, craftRay, lightWithin, refill } from '../../../../../../../../src/makers/cosmos/galaxy/physics/nebular/crafted/front';
import { map, read, site } from './site';

describe('second pair of distances', () => {
  const g = craftGas(site(3)), m = buildCraftMap(map, g, read);
  it('lies in order and only where there is a piece', () => {
    let covered = 0;
    for (let t = 0; t < m.n * m.n; t++) {
      const c = m.data[4 * t + 3]!;
      expect(c).toBeGreaterThanOrEqual(0); expect(c).toBeLessThan(1.0001);
      if (c < 1e-3) continue;
      covered++;
      expect(m.data[4 * t + 1]! / c).toBeGreaterThanOrEqual(m.data[4 * t]! / c - 1e-4);
    }
    expect(covered).toBeGreaterThan(10); expect(covered).toBeLessThan(0.5 * m.n * m.n);
  });
  it('lets light through where nothing stands, and stops it on dense gas', () => {
    const ball = (n: number) => ({
      pieces: [
        { kind: 'globule' as const, centre: [3, 0, 0] as [number, number, number],
          reach: 1, period: 5, fold: 0, rough: 0, phase: [0, 0, 0] as [number, number, number],
      segments: [{ a: [3, 0, 0] as [number, number, number], b: [3.01, 0, 0] as [number, number, number], ra: 0.4, rb: 0.4, na: n, nb: n }] }], hydrogen: 0, share: 0 });
    const out = new Float64Array(4);
    craftRay(ball(2e4), read, [1, 0, 0], 0.01, 6, 100, 6, [0], out);
    expect(out[3]).toBe(1);
    expect(out[0]).toBeGreaterThan(2.3); expect(out[0]).toBeLessThan(3);
    expect(out[1]).toBeGreaterThan(3.2); expect(out[1]).toBeLessThan(3.8);
    craftRay(ball(2e4), read, [0, 1, 0], 0.01, 6, 100, 6, [0], out); expect(out[3]).toBe(0);
    craftRay(ball(120), read, [1, 0, 0], 0.01, 6, 100, 6, [0], out); expect(out[3]).toBe(0);
  });
  it('sends out as much light as the plain map', () => {
    let plain = 0, with2 = 0;
    for (let t = 0; t < m.n * m.n; t++) {
      const c = m.data[4 * t + 3]!, used = map.absorbed[t]!, solid = map.solid[t]!, K = map.K[t]!, w = map.w[t]!, R = map.R[t]!;
      plain += solid * used;
      if (c < 1e-3) { with2 += solid * used; continue; }
      const [a, b, rho] = [0, 1, 2].map(i => map.meanR * Math.exp(m.data[4 * t + i]! / c)) as [number, number, number], before = used * lightWithin(K, w, a / R);
      const skin = a < R ? 1 - before : 0;
      with2 += solid * ((1 - c) * used + c * (before + skin + used * (1 - lightWithin(K, w, b / R)) * refill(a, b, rho, R)));
      plain += solid * c * (a < R ? 1 - used : 0);
    }
    expect(with2 * m.balance / plain).toBeGreaterThan(0.99); expect(with2 * m.balance / plain).toBeLessThan(1.01);
  });
  it('covers the same sky at any useful map size', () => {
    const half = buildCraftMap(map, g, read, 96), full = buildCraftMap(map, g, read, 192), mean = (d: Float32Array) => d.reduce((s, x, i) => s + (i % 4 === 3 ? x : 0), 0) / (d.length / 4);
    expect(mean(half.data) / mean(full.data)).toBeGreaterThan(0.85); expect(mean(half.data) / mean(full.data)).toBeLessThan(1.15);
  });
});
