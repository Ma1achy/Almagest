import { describe, expect, it } from 'vitest';
import { type PageData, billowBlock, cross, dot, eastNorth, half, lonlat, skipMaps } from '../../../../../src/kinds/land/planet/data';
import { type PageKey, ASKS, wanted } from '../../../../../src/kinds/land/planet/solid/pages';

const un = (h: number) => { const e = h >> 10 & 31, m = h & 1023, v = e ? 2 ** (e - 15) * (1 + m / 1024) : 2 ** -14 * m / 1024; return h & 0x8000 ? -v : v; };
const page = (texel: number, size: number, at: [number, number], top: (x: number, y: number) => number): PageData => {
  const c = lonlat(...at), [e, n] = eastNorth(c), m = size / 16, lo = new Float32Array(m * m * 2).fill(1e4), hi = new Float32Array(m * m * 2).fill(-1e4); for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) { const t = top(x, y); if (t > 0) { lo[(y * m + x) * 2] = 0.5; hi[(y * m + x) * 2] = t; } }
  return { c, e, n, texel, size, lo, hi, span: [], heights: new Uint16Array(0), ext: new Uint16Array(0), kind: new Uint8Array(0), land: new Uint16Array(0), landSize: 0 };
};
describe('planet maps', () => {
  it('half floats round trip over the range of light', () => { for (const x of [0, 1e-6, 3.3e-3, 1, 19, 8300, 60000, -0.37]) expect(Math.abs(un(half(x)) - x)).toBeLessThanOrEqual(Math.abs(x) / 2000 + 6e-8); expect(un(half(1e9))).toBe(65504); });
  it('local axes are right-handed and level', () => { const d = lonlat(-118, -24), [e, n] = eastNorth(d); expect(dot(e, d)).toBeCloseTo(0, 12); expect(dot(cross(e, n), d)).toBeCloseTo(1, 12); });
  it('a coarse skip map knows the tops of a finer page inside it', () => {
    const fine = page(0.03, 256, [10, 20], (x, y) => (x === 7 && y === 9 ? 2.6 : 0)), wide = page(0.6, 256, [10, 20], () => 0.9); skipMaps([fine, wide], 6371);
    const best = (s: Uint16Array) => { let m = -1e9; for (let i = 1; i < s.length; i += 4) m = Math.max(m, un(s[i]!)); return m; }; expect(best(wide.span[0]!)).toBeCloseTo(2.6, 2); expect(best(wide.span.at(-1)!)).toBeCloseTo(2.6, 2); expect(best(fine.span[0]!)).toBeCloseTo(2.6, 2);
  });
  it('every level of a skip map covers the blocks beside it', () => { const p = page(1, 256, [0, 0], (x, y) => (x === 4 && y === 4 ? 5 : 0)); skipMaps([p], 6371); const n = 16, s = p.span[0]!; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) expect(un(s[(y * n + x) * 4 + 1]!) > 0).toBe(Math.abs(x - 4) <= 1 && Math.abs(y - 4) <= 1); });
  it('billows have the spread the shader assumes', () => { const b = billowBlock(); let s = 0, q = 0; const n = b.length / 4; for (let i = 0; i < b.length; i += 4) { s += b[i]! / 127; q += (b[i]! / 127) ** 2; } const sd = Math.sqrt(q / n - (s / n) ** 2); expect(Math.abs(s / n)).toBeLessThan(0.05); expect(Math.abs(sd - 0.165)).toBeLessThan(0.012); });
  it('page requests are read back once each, coarse first, with every coarser page', () => {
    const put = (k: PageKey) => [(k.i | k.face << 25) >>> 0, (k.j | k.level << 25) >>> 0], a = { face: 5, level: 24, i: 16777215, j: 3 }, b = { face: 2, level: 3, i: 1, j: 7 }, d = new Uint32Array(8 + ASKS * 2); d[0] = 3; d.set([...put(a), ...put(b), ...put(a)], 8); const w = wanted(d); expect(w.at(-1)).toEqual(a); expect(w).toContainEqual(b); expect(new Set(w.map(k => Object.values(k).join())).size).toBe(w.length); for (const k of w) if (k.level > 1) expect(w).toContainEqual({ face: k.face, level: k.level - 1, i: k.i >> 1, j: k.j >> 1 });
  });
});
