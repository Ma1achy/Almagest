import { expect, it } from 'vitest';
import { universeOf } from '../../../src/names/universe';
import { hashCell } from '../../../src/universe/noise';

/** Seeds next to one another, a thousand apart (which repeated each other's draws before 24 December 2026), at the ends, and from words. */
const SEEDS = [1, 2, 3, 1000, 1001, 1002, 2001, 3001, 41001, 2 ** 31 - 1, 2 ** 31 - 1001, ...['rainy tuesday', 'seven grey kettles', 'a', 'b'].map(w => universeOf(w)!)];
/** All that hosts.ts asks for: three rungs for each level of tiles, and the draws by law from 200 on. */
const FAMILIES = [...Array.from({ length: 48 }, (_, i) => i - 4), ...Array.from({ length: 48 }, (_, i) => 196 + i)];
const key = (n: { hi: number; lo: number }) => n.hi * 2 ** 21 + (n.lo >>> 11);

it('no two universes, families or cells share a draw, nor does one repeat another a step on', () => {
  const seen = new Map<number, string>(); let n = 0;
  for (const seed of SEEDS) for (const f of FAMILIES) for (const [x, y, z] of [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [f, 0, 0], [0, f, seed], [107, 334, 77], [1e10, -3, 5]] as const) {
    const at = [seed, f, x, y, z].join(), k = key(hashCell(seed, f, x, y, z)), had = seen.get(k);
    if (had !== undefined) expect(had, `${at} has the draw of`).toBe(at); else { seen.set(k, at); n++; }
  }
  expect(n).toBeGreaterThan(SEEDS.length * FAMILIES.length * 8);
});
it('draws of two universes have nothing to do with each other: half of the bits differ', () => {
  const bits = (v: number) => { let c = 0; for (v >>>= 0; v; v &= v - 1) c++; return c; };
  for (const [a, b] of [[1, 2], [1, 1001], [1, 2001], [2, 1002]] as const) for (const step of [0, 1]) {
    let d = 0, n = 0; for (let f = 0; f < 40; f++) for (let x = 0; x < 50; x++) { const p = hashCell(a, f + step, x, 3, 5), q = hashCell(b, f, x, 3, 5); d += bits(p.hi ^ q.hi) + bits(p.lo ^ q.lo); n += 64; }
    expect(d / n, `${a} against ${b}, ${step} family on`).toBeGreaterThan(.49); expect(d / n).toBeLessThan(.51);
  }
});
it('draws are even: every eighth of the range has its eighth', () => {
  const count = new Array<number>(8).fill(0); for (const seed of [1, 1001, 77]) for (let f = 0; f < 40; f++) for (let x = 0; x < 200; x++) count[hashCell(seed, f, x, -x, 9).hi >>> 29]!++;
  for (const c of count) expect(Math.abs(c / 3000 - 1)).toBeLessThan(.08);
});
