import { describe, expect, it } from 'vitest';
import { seconds, steps, YEAR_S } from '../../../../src/universe/time/clock';
import { origins, type Law, type Origin } from '../../../../src/universe/web/origins';

const law: Law = { name: 'test.origins', cellPc: 20, windowS: 1000 * YEAR_S, many: .3 }, how = (imagined: number) => ({ imagined, peoples: 1 }), now = steps(123456.789 * YEAR_S), AGO = 9000 * YEAR_S;
const at = (near: readonly [number, number, number], reach: number, x = 1, t = now, ago = AGO, galaxy = 77) => origins(galaxy, law, near, reach, t, ago, how(x)), key = (o: Origin) => JSON.stringify([o.seed, o.at, String(o.born)]), off = (o: Origin, p: readonly number[]) => Math.hypot(...o.at.map((v, i) => v - p[i]!));
describe('where life that spreads began', () => {
  it('two stars that ask agree on every origin near both', () => {
    const a = [3, -7, 11] as const, b = [28, 9, -4] as const, A = at(a, 60), B = at(b, 60), both = (l: Origin[]) => l.filter(o => off(o, a) <= 60 && off(o, b) <= 60).map(key); expect(A.length).toBeGreaterThan(50); expect(both(A).length).toBeGreaterThan(20); expect(both(A)).toEqual(both(B));
    for (const o of A) { expect(off(o, a)).toBeLessThanOrEqual(60); expect(o.born <= now).toBe(true); expect(seconds(now - o.born)).toBeLessThanOrEqual(AGO); } expect(new Set(A.map(o => o.seed)).size).toBe(A.length);
  });
  it('an origin stays where and when it was, whatever the hour of asking', () => { const later = now + steps(2500 * YEAR_S), old = at([0, 0, 0], 50).filter(o => seconds(later - o.born) <= AGO), then = at([0, 0, 0], 50, 1, later); expect(then.filter(o => o.born <= now).map(key)).toEqual(old.map(key)); expect(then.length).toBeGreaterThan(old.length); });
  it('none at 0, and a higher setting only adds; about as many as the law says', () => {
    expect(at([0, 0, 0], 80, 0)).toEqual([]); let had: string[] = []; for (const x of [.01, .2, .5, 1]) { const l = at([0, 0, 0], 80, x).map(key); for (const k of had) expect(l).toContain(k); had = l; }
    const due = 4 / 3 * Math.PI * 80 ** 3 / 20 ** 3 * 9 * .3; expect(had.length / due).toBeGreaterThan(.85); expect(had.length / due).toBeLessThan(1.15);
  });
  it('another galaxy has others, times before the clock\'s zero work, and too wide a look is refused', () => { const a = new Set(at([0, 0, 0], 50).map(key)); expect(at([0, 0, 0], 50, 1, now, AGO, 78).some(o => a.has(key(o)))).toBe(false); expect(at([0, 0, 0], 50, 1, -now).length).toBeGreaterThan(20); expect(() => at([0, 0, 0], 5000)).toThrow(RangeError); });
});
