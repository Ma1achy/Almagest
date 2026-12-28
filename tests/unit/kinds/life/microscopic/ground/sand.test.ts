import { valueOf } from '../../../../names/value';
import { describe, expect, it } from 'vitest';
import { sandRays } from './rays';
import OLD from './sand.json';
import { OLD_BED, address, grain, heights, lay, sight } from '../../../../../../src/kinds/life/microscopic/sand';

/** What sand.cpp of cloud/inner-zoom has at the same pixels, by the same draws of chance; one sample each. */
describe('a bed of sand is the old one', () => {
  it.each(OLD.map(o => [`${o.mode} ${o.F} um`, o] as const))('%s', (_, o) => {
    const s = lay(OLD_BED, o.F), w = sight(s, o.W, { film: !!o.film });
    expect(s.ids.length).toBe(o.grains); expect(s.target).toBe(o.target); expect(s.ids[s.target]).toBe(o.id); expect([...s.n]).toEqual(o.n); expect(s.list.length).toBe(o.list);
    s.axis.forEach((x, i) => expect(x).toBeCloseTo(o.axis[i]!, 12));
    s.org.forEach((x, i) => expect(Math.abs(x - o.org[i]!)).toBeLessThan(2e-6));
    if (o.mode === 'height') { const h = heights(s, o.W, o.H, 0, 0, o.at.map(a => [a[0]!, a[1]!] as const)); o.at.forEach((a, i) => expect(Math.abs(h[i]! - a[2]!), `${a[0]} ${a[1]}`).toBeLessThan(2e-3)); return; }
    const { actual, samples, drawsPerRay } = sandRays(s, w, o);
    expect(actual.every(x => Number.isFinite(x) && x >= 0)).toBe(true);
    const off = o.at.map(([, , ...v], pixel) => {
      expect(samples[4 * pixel + 3]).toBeLessThanOrEqual(drawsPerRay);
      expect(actual[4 * pixel + 3]).toBe(1);
      const q = [...samples.subarray(4 * pixel, 4 * pixel + 3)];
      return Math.max(...q.map((c, i) => Math.abs(c - v[i]!) / Math.max(0.05, v[i]!)));
    }).sort((a, b) => a - b);
    expect(off[Math.floor(off.length * 0.9)]).toBeLessThan(1e-3);
  });
  it('holds other beaches too: the address of each is a clear quartz grain at the top', () => {
    for (const seed of [1, 2, 77]) { const bed = { seed, share: [0.3, 0.1, 0.35, 0.1, 0.12, 0.03] as const }, a = valueOf(address(bed)), s = lay(bed, 1000); expect(s.target).toBeGreaterThanOrEqual(0); expect(grain(s, s.target).kind).toBe(0); expect(a.axis[2]).toBeGreaterThan(0.4); }
  });
});
