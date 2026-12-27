import { describe, expect, it } from 'vitest';
import OLD from './sand.json';
import { OLD_BED, address, grain, heights, lay, sample, sight } from '../../../../../src/kinds/small/sand';

/** What sand.cpp of cloud/inner-zoom has at the same pixels, by the same draws of chance; one sample each. */
describe('a bed of sand is the old one', () => {
  it.each(OLD.map(o => [`${o.mode} ${o.F} um`, o] as const))('%s', (_, o) => {
    const s = lay(OLD_BED, o.F), w = sight(s, o.W, { film: !!o.film });
    expect(s.ids.length).toBe(o.grains); expect(s.target).toBe(o.target); expect(s.ids[s.target]).toBe(o.id); expect([...s.n]).toEqual(o.n); expect(s.list.length).toBe(o.list);
    s.axis.forEach((x, i) => expect(x).toBeCloseTo(o.axis[i]!, 12)); // Two picometres: a climb on a rounded top ends where a step no longer gains anything.
    s.org.forEach((x, i) => expect(Math.abs(x - o.org[i]!)).toBeLessThan(2e-6));
    if (o.mode === 'height') { const h = heights(s, o.W, o.H, 0, 0, o.at.map(a => [a[0]!, a[1]!] as const)); o.at.forEach((a, i) => expect(Math.abs(h[i]! - a[2]!), `${a[0]} ${a[1]}`).toBeLessThan(2e-3)); return; }
    // A path is a chain of draws: a hair at its first corner can send it elsewhere, so not all are asked for.
    const off = o.at.map(([x, y, ...v]) => { const q = sample(s, w, o.mode as 'light', x!, y!, 0, o.W, o.H, o.ap); return Math.max(...q.map((c, i) => Math.abs(c - v[i]!) / Math.max(0.05, v[i]!))); }).sort((a, b) => a - b);
    expect(off[Math.floor(off.length * 0.9)]).toBeLessThan(1e-3);
  });
  it('holds other beaches too: the address of each is a clear quartz grain at the top', () => {
    for (const seed of [1, 2, 77]) { const bed = { seed, share: [0.3, 0.1, 0.35, 0.1, 0.12, 0.03] as const }, a = address(bed), s = lay(bed, 1000); expect(s.target).toBeGreaterThanOrEqual(0); expect(grain(s, s.target).kind).toBe(0); expect(a.axis[2]).toBeGreaterThan(0.4); }
  });
});
