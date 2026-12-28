import { describe, expect, it } from 'vitest';
import { Generator, blur, percentiles } from '../../../../../src/kinds/life/microscopic/numpy';
import { cells, fbm } from '../../../../../src/kinds/life/microscopic/noise';
import gold from './numpy.json';

// numpy.json: NumPy and cloud/inner-zoom's scope.py and dense.py, run on 25 December 2026.
const near = (a: ArrayLike<number>, b: ArrayLike<number>, e = 1e-12) => { expect(a.length).toBe(b.length); for (let i = 0; i < a.length; i++) expect(Math.abs(a[i]! - b[i]!)).toBeLessThanOrEqual(e * Math.max(1, Math.abs(b[i]!))); };
describe('what the small world took from NumPy', () => {
  it('draws the same numbers', () => {
    const g = new Generator(9); expect([1, 2, 3, 4, 5].map(() => g.random())).toEqual(gold.random);
    const n = new Generator(4), all = Float64Array.from({ length: 400000 }, () => n.gauss());
    near([...all.slice(0, 6), all.reduce((a, b) => a + b, 0), all.reduce((a, b) => Math.max(a, Math.abs(b)), 0)], gold.gauss, 1e-9);
    const p = new Generator(3), lam = [.5, 3, 9.9, 10, 11, 60, 420, 900, 5e4];
    expect([...lam, ...lam, ...lam].map(x => p.poisson(x))).toEqual(gold.poisson);
    let s = 0; for (let i = 0; i < 200000; i++) s += p.poisson(13.7); expect(s).toBe(gold.psum);
  });
  it('blurs and counts alike', () => {
    const g = new Generator(7), a = Float64Array.from({ length: 23 * 34 }, () => g.random()); near(a.slice(0, 3), gold.a);
    for (const [s, want] of Object.entries(gold.blur)) { const b = blur(a, 34, 23, Number(s)); near([b[0]!, b[7 * 34 + 20]!, b[22 * 34 + 33]!], want); }
    near(percentiles(a, [1, 50, 99.5]), gold.perc);
  });
  it('has the same noise and cells', () => {
    near([fbm(1.3, 2.2, 31, 5, .03), fbm(-7.7, -.4, 31, 5, .03), fbm(900.1, 33, 31, 5, .03)], gold.fbm);
    for (const k of [0, 1]) { near(Object.values({ ...cells([1.3, -7.7][k]!, [2.2, -.4][k]!, 31) }), gold.cells.map(v => v[k]!)); near(Object.values({ ...cells([1.3, -7.7][k]!, [2.2, -3.4][k]!, 300, .16, true) }), gold.hexa.map(v => v[k]!)); }
  });
});
