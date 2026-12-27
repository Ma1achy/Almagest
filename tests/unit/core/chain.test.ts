import { expect, it } from 'vitest';
import { LAYERS, bellDraw, byName, childOf, draw, inCell, inSpace, wideChild } from '../../../src/core/chain';

const world = 20261225;
/** One address each: a tree in a cell of a species of a community, and a part of it. */
const deep = (c: number, s: number, i: number, j: number, p: number) => childOf(inCell(byName(childOf(world, 'community', c), 'species', `tree ${s}`), 'individual', 2, 14, i, j), 'part', p);
const addresses = Array.from({ length: 4000 }, (_, n) => [n % 5, n % 7, n % 61 - 30, Math.floor(n / 61), n % 3] as const);

it('an address gives the same seed in whatever order the world is loaded', () => {
  const once = new Map(addresses.map(a => [a.join(), deep(...a)])), mixed = [...addresses].sort((a, b) => draw(1, 'test.order', a[2] * 1000 + a[3]) - draw(1, 'test.order', b[2] * 1000 + b[3]));
  for (const a of mixed) { deep(a[0] + 1, a[1], a[3], a[2], 9); expect(deep(...a)).toBe(once.get(a.join())); }
});
it('no two addresses share a seed, and neighbours are nothing alike', () => {
  const all = addresses.map(a => deep(...a)); expect(new Set(all).size).toBe(all.length);
  for (const l of LAYERS) { let same = 0; for (let i = -500; i < 500; i++) { let x = childOf(world, l, i) ^ childOf(world, l, i + 1); while (x) { same += x & 1; x >>>= 1; } } expect(same / 32000).toBeGreaterThan(0.48); expect(same / 32000).toBeLessThan(0.52); }
  // The layers, the ways to name a child and the axes of a cell are apart from each other.
  expect(new Set([...LAYERS.map(l => childOf(world, l)), ...LAYERS.map(l => inCell(world, l, 0, 0, 0, 0)), ...LAYERS.map(l => byName(world, l, 'a')), inCell(world, 'land', 0, 3, 1, 2), inCell(world, 'land', 0, 3, 2, 1), inCell(world, 'land', 1, 3, 1, 2), inCell(world, 'land', 0, 4, 1, 2), byName(world, 'land', 'ab'), byName(world, 'land', 'ba'), inSpace(world, 'place', 0, 0, 0, 0), inSpace(world, 'place', 0, 1, 2, 3), inSpace(world, 'place', 0, 3, 2, 1), inSpace(world, 'place', 1, 1, 2, 3), inSpace(world, 'place', 0, 1, 2, 3, 1)]).size).toBe(50);
});
it('draws are even, bells are bells, and one question does not tell of another', () => {
  const n = 20000, a = Array.from({ length: n }, (_, i) => draw(childOf(world, 'individual', i), 'tree.lean')), b = Array.from({ length: n }, (_, i) => draw(childOf(world, 'individual', i), 'tree.tone')), g = Array.from({ length: n }, (_, i) => bellDraw(world, 'test.bell', i)), mean = (v: number[]) => v.reduce((x, y) => x + y, 0) / n;
  expect(mean(a)).toBeCloseTo(0.5, 2); expect(Math.abs(mean(a.map((x, i) => (x - 0.5) * (b[i]! - 0.5))) * 12)).toBeLessThan(0.03); expect(Math.abs(mean(g))).toBeLessThan(0.03); expect(mean(g.map(x => x * x))).toBeCloseTo(1, 1);
});
it('the numbers stay: worlds that people have seen go by them', () => {
  expect([childOf(1, 'world'), inCell(1, 'land', 3, 12, -5, 77, 2), byName(1, 'species', 'oak'), childOf(childOf(1, 'species', 4), 'part', -1)]).toEqual([140469301, 2369753643, 447305479, 1091399752]);
});
it('stars get 53 bits, all their own', () => {
  const all = Array.from({ length: 5000 }, (_, i) => wideChild(world, 'system', i)); expect(new Set(all.map(x => Math.floor(x / 4294967296))).size).toBeGreaterThan(4950);
  for (const [i, x] of all.entries()) { expect(Number.isSafeInteger(x)).toBe(true); expect(x % 4294967296).toBe(childOf(world, 'system', i)); }
});
