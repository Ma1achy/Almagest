/** Pages of ground (src/photometric/body/land): pure functions of their place whose edges hold the same numbers. */
import { expect, it } from 'vitest';
import { CELLS, STORE, direction, faceOf, nodeAt, onFace, pageIndex, pagesTo } from '../../src/photometric/body/land/cube';
import { DIRECTIONS, HALF, makePage, shareOf, type Page } from '../../src/photometric/body/land/page';
import { DRY, world } from '../../src/photometric/body/land/relief';

const w = world({ seed: 4, gravity: 3.71, oldestGyr: 3.85 }, 3.3895e6), K = DRY.length;
const at = (x: number, y: number) => (y + 1) * STORE + x + 1;
/** What a node holds: height, and its share of every substance of the planet's list. */
const height = (p: Page, k: number) => p.midM + p.height[2 * k]!;
const shares = (p: Page, k: number) => {
  const s = new Float64Array(K);
  let rest = 1;
  p.names.forEach((q, c) => { const v = shareOf(p, k, c); s[q]! += v; rest -= v; });
  return s.map((v, q) => v + Math.max(rest, 0) * p.rest[q]!);
};
/** The largest differences over pairs of nodes that are one place. */
function gap(a: Page, b: Page, pairs: [number, number][]) {
  let h = 0, lost = 0, share = 0, cover = 0;
  for (const [i, j] of pairs) {
    h = Math.max(h, Math.abs(height(a, i) - height(b, j))); lost = Math.max(lost, Math.abs(a.height[2 * i + 1]! - b.height[2 * j + 1]!));
    const p = shares(a, i), q = shares(b, j);
    p.forEach((v, k) => { share = Math.max(share, Math.abs(v - q[k]!)); });
    for (let k = 0; k < 4; k++) cover = Math.max(cover, Math.abs(a.cover[4 * i + k]! - b.cover[4 * j + k]!));
  }
  return { h, lost, share, cover };
}
const nodes = Array.from({ length: CELLS + 1 }, (_, n) => n);

it('finds the place of a direction on the face it was made from', () => {
  for (let f = 0; f < 6; f++) for (const [u, v] of [[0.3, -0.8], [-0.99, 0.2], [0, 0]]) {
    const q = faceOf(direction(f, u!, v!));
    expect(q.face).toBe(f); expect(q.u).toBeCloseTo(u!, 12); expect(q.v).toBeCloseTo(v!, 12);
  }
  expect(pageIndex(5, 2, 3, 3)).toBe(pagesTo(2) - 1); expect(pageIndex(0, 3, 0, 0)).toBe(pagesTo(2));
});

// Heights are stored from the page's middle in single precision: 0.5 mm at 10 km.
it.each([[1, 0, 0], [3, 2, 5], [9, 300, 211], [15, 20000, 14021]])('meets its neighbours on a face, level %i', (level, i, j) => {
  const p = makePage(w, 2, level, i, j), right = makePage(w, 2, level, i + 1, j), above = makePage(w, 2, level, i, j + 1);
  const x = gap(p, right, nodes.flatMap(n => [[at(64, n), at(0, n)], [at(65, n), at(1, n)]] as [number, number][])), y = gap(p, above, nodes.map(n => [at(n, 64), at(n, 0)]));
  for (const g of [x, y]) { expect(g.h).toBeLessThan(1e-3); expect(g.lost).toBeLessThan(1e-6); expect(g.cover).toBe(0); expect(g.share).toBeLessThan(0.03); }
  let far = 0;
  for (let n = 1; n < HALF - 1; n++) for (let q = 0; q < DIRECTIONS; q++) far = Math.max(far, Math.abs(p.horizon[(n * HALF + 33) * DIRECTIONS + q]! - right.horizon[(n * HALF + 1) * DIRECTIONS + q]!));
  expect(far).toBeLessThanOrEqual(1);
}, 60000);

it('meets the next face on all twelve edges and at the corners', () => {
  const level = 1, pages = new Map<string, Page>(), key = (d: number[]) => d.map(x => Math.round(x * 1e9)).join();
  const seen = new Map<string, [Page, number][]>();
  for (let f = 0; f < 6; f++) for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
    const p = makePage(w, f, level, i, j);
    pages.set([f, i, j].join(), p);
    for (const y of nodes) for (const x of nodes) {
      const d = onFace(f, nodeAt(level, i * CELLS + x), nodeAt(level, j * CELLS + y));
      if (d.filter(v => Math.abs(v) === 1).length > 1) seen.set(key(d), [...seen.get(key(d)) ?? [], [p, at(x, y)]]);
    }
  }
  expect(seen.size).toBe(12 * 127 + 8);
  let h = 0, share = 0, corners = 0;
  for (const all of seen.values()) {
    if (all.length === 3) corners++;
    for (const [p, k] of all.slice(1)) { const g = gap(all[0]![0], p, [[all[0]![1], k]]); h = Math.max(h, g.h); share = Math.max(share, g.share); }
  }
  expect(corners).toBe(8); expect(h).toBeLessThan(1e-3); expect(share).toBeLessThan(0.03);
}, 60000);

it('agrees on an edge between pages that name different substances', () => {
  let mixed = 0, share = 0;
  for (let f = 0; f < 6; f++) for (let j = 0; j < 8; j++) for (let i = 0; i < 7; i++) {
    const a = makePage(w, f, 3, i, j), b = makePage(w, f, 3, i + 1, j);
    if (a.names.join() === b.names.join()) continue;
    mixed++; share = Math.max(share, gap(a, b, nodes.map(n => [at(64, n), at(0, n)])).share);
  }
  expect(mixed).toBeGreaterThan(2); expect(share).toBeLessThan(0.01);
}, 120000);

it('is the same alone and after fifty others', () => {
  const alone = makePage(world({ seed: 4, gravity: 3.71, oldestGyr: 3.85 }, 3.3895e6), 1, 7, 90, 31);
  for (let k = 0; k < 50; k++) makePage(w, k % 6, 3 + k % 9, k % 8, (3 * k) % 8);
  expect(makePage(w, 1, 7, 90, 31)).toEqual(alone);
}, 60000);

it('holds the parent\'s ground, less what the parent cannot show', () => {
  const p = makePage(w, 4, 5, 13, 9), up = makePage(w, 4, 4, 6, 4);
  let sum = 0, relief = 0;
  for (let y = 0; y <= 64; y += 2) for (let x = 0; x <= 64; x += 2) { const a = height(p, at(x, y)); sum += (a - height(up, at(32 + x / 2, 32 + y / 2))) ** 2; relief += (a - p.midM) ** 2; }
  expect(Math.sqrt(sum / relief)).toBeLessThan(0.5);
}, 60000);
