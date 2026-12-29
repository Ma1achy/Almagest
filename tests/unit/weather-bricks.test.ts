import { expect, it } from 'vitest';
import { Weather } from '../../src/weather/core';
import type { V3 } from '../../src/weather/march/sky';

const unit = (v: readonly number[]) => { const l = Math.hypot(...v); return v.map(x => x / l) as unknown as V3; };
const one = (h: number) => { const e = h >> 10 & 31, m = h & 1023, a = e ? (1 + m / 1024) * 2 ** (e - 15) : m * 2 ** -24; return h & 0x8000 ? -a : a; };
const SIDE = 18, IN = 16;
function heaps() {
  const like = [6.371e6, 7.29e-5, 9.81, 101325, 0] as const, w = 32, land = new Float32Array(w * w / 2 * 6).map((_, i) => i % 6 === 0 ? -3000 : 0), end = <T>(g: Generator<number, T>) => { for (;;) { const s = g.next(); if (s.done) return s.value; } };
  const maker = new Weather(), history = end(new Weather().history(end(new Weather().climate(land, like, 1, 32, 1)), like, 32, 1)); maker.sky(history, land, like, 48, undefined, 32, 64);
  const c = Array.from({ length: 12 }, (_, i) => { const a = 30 * i * Math.PI / 180, b = (i % 3 - 1) * 0.12; return unit([Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b)]); }).find(c => maker.grow({ c, half: 6, cells: 100, topKm: 4, storms: false }).count > 0)!;
  const at = { c, half: 6, cells: 100, topKm: 4, storms: false }; return { maker, block: maker.grow(at), stock: maker.stock(at) };
}
const { maker, block, stock } = heaps(), half = block.cells / 2;
const cell = (x: number, y: number, z: number) => x < 0 || y < 0 || z < 0 || x >= block.cells || y >= block.cells || z >= block.levels ? null : block.words[(z * block.cells + y) * block.cells + x]!;
it('bricks poured one by one are the block that is grown whole', () => {
  expect(stock.count).toBe(block.count); expect(stock.cellKm).toBeCloseTo(0.12, 6); expect(Buffer.from(stock.foot.buffer).equals(Buffer.from(block.foot.buffer))).toBe(true);
  const near = -2 * stock.cellKm; let same = 0, filled = 0, near_ = 0, worst = 0, over = 0, cloud = 0, empty = 0;
  for (let k = 0; k < stock.held.length; k++) {
    const q: V3 = [k % stock.n[0] + stock.lo[0], Math.floor(k / stock.n[0]) % stock.n[1] + stock.lo[1], Math.floor(k / stock.n[0] / stock.n[1])];
    const b = maker.brick(stock.id, 1, ...q); if (!stock.held[k]) { empty++; expect(b.most).toBeLessThan(near); }
    for (let i = 0; i < SIDE ** 3; i++) {
      const old = cell(q[0] * IN + i % SIDE - 1 + half, q[1] * IN + Math.floor(i / SIDE) % SIDE - 1 + half, q[2] * IN + Math.floor(i / SIDE / SIDE) - 1); if (old === null) continue;
      const a = one(old & 0xffff), v = one(b.words[i]! & 0xffff); if (a > 0) cloud++;
      if (a >= near + 1e-3) { near_++; if (old === b.words[i]) same++; else { /* the block's own sweep had filled it in from its neighbours */ filled++; expect(v).toBeCloseTo(near, 3); worst = Math.max(worst, Math.abs(a - v)); } } else { over = Math.max(over, Math.abs(Math.max(a, -0.6) - Math.max(v, -0.6))); expect(v).toBeLessThan(near + 2e-3); }
    }
  }
  if (process.env.SHOW) console.log('BRICKS', stock.held.length, 'empty', empty, 'in cloud', cloud, 'near', near_, 'same', same, 'worst of the rest', worst, 'farther off', over);
  expect(cloud).toBeGreaterThan(1000); expect(same + filled).toBe(near_); expect(filled).toBeLessThan(0.005 * near_); expect(worst).toBeLessThan(0.1 * stock.cellKm);
}, 120000);
it('a coarse brick holds the same clouds at its own places', () => {
  let n = 0, off = 0, mean = 0;
  for (let q = 0; q < 16; q++) {
    const x = q % 4 - 2, y = Math.floor(q / 4) - 2, big = maker.brick(stock.id, 2, x, y, 0), small = new Map<string, ReturnType<typeof maker.brick>>();
    // The middle of a cell of 2 is the corner of eight fine ones: their mean is it, but for the bend of the shape between them.
    for (let i = 0; i < 4096; i++) {
      const p = [i % 16, Math.floor(i / 16) % 16, Math.floor(i / 256)] as const, a = one(big.words[((p[2] + 1) * SIDE + p[1] + 1) * SIDE + p[0] + 1]! & 0xffff); if (a < 0) continue; let s = 0;
      for (let k = 0; k < 8; k++) { const f = [2 * (16 * x + p[0]) + (k & 1), 2 * (16 * y + p[1]) + (k >> 1 & 1), 2 * p[2] + (k >> 2)], c = f.map(v => Math.floor(v / 16)), name = c.join(); let b = small.get(name); if (!b) small.set(name, b = maker.brick(stock.id, 1, c[0]!, c[1]!, c[2]!)); const l = f.map((v, j) => v - 16 * c[j]! + 1); s += one(b.words[(l[2]! * SIDE + l[1]!) * SIDE + l[0]!]! & 0xffff) / 8; }
      n++; off = Math.max(off, Math.abs(a - s)); mean += Math.abs(a - s); }
  }
  if (process.env.SHOW) console.log('COARSE', n, 'cells in cloud, worst', off, 'mean', mean / n); expect(n).toBeGreaterThan(300); expect(off).toBeLessThan(0.6 * stock.cellKm); expect(mean / n).toBeLessThan(0.1 * stock.cellKm);
}, 120000);
