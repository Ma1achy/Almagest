// The one lattice (BRICKS.md 3.1): keys, levels, root grid and the descent.
import { describe, expect, test } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import traverse from '../../src/shaders/photometric/volume/vt-traverse.wgsl?raw';
import { CLIPMAP_CELL } from '../../src/photometric/generated/config';
import { encodeCellKey53, vtCellSize, vtLevel, vtRootLevel, vtVoxel } from '../../src/photometric/volume/lattice';
import { VtTwin, type V3 } from '../../src/photometric/volume/sample-twin';
import { buildFixture, lcg } from './vt-fixture';

describe('vt lattice', () => {
  test('cell and voxel edges extend the starfield lattice upward', () => {
    expect(vtCellSize(1)).toBe(CLIPMAP_CELL);
    expect(vtCellSize(0)).toBe(2 * CLIPMAP_CELL);
    expect(vtVoxel(3)).toBeCloseTo(CLIPMAP_CELL / 4 / 16, 12);
    expect(vtRootLevel(3.2)).toBe(0);
    expect(vtRootLevel(0.5)).toBe(1);
    // About four root cells across the disc.
    for (const h of [0.7, 3.2, 9, 30]) expect(2 * h / vtCellSize(vtRootLevel(h))).toBeLessThanOrEqual(4.0001);
  });
  test('keys pack the starfield range exactly and stay distinct outside it', () => {
    const seen = new Set<number>();
    for (let l = 1; l <= 15; l++) for (const [x, y, z] of [[0, 0, 0], [-1, 2, -3], [65535, -65536, 16383]]) {
      const k = encodeCellKey53(l, x!, y!, z!);
      expect(k).toBeGreaterThanOrEqual(0);
      expect(seen.has(k)).toBe(false);
      seen.add(k);
    }
    expect(encodeCellKey53(0, 1, 2, 3)).toBeGreaterThanOrEqual(0);
    expect(encodeCellKey53(-1, 1, 2, 3)).toBeLessThan(0);
    expect(encodeCellKey53(-2, 1, 2, 3)).not.toBe(encodeCellKey53(-1, 1, 2, 3));
  });
  test('vt_level: WGSL equals the twin, continuous and reads a voxel in [fp, 2 fp)', () => {
    const fps = [1e-6, 3e-5, 1e-4, 7e-4, 2e-3, 0.01, 0.05, 0.2, 1];
    const code = `${traverse.replace(/^@group.*$/gm, '')}
      @group(0) @binding(0) var<storage, read_write> r: array<f32>;
      @compute @workgroup_size(1) fn main() {
        ${fps.map((f, i) => `r[${i}] = clamp(f32(0) + log2(vt_edge(0) / (VT_INTERIOR * ${f})), 0.0, 9.0);`).join('\n')}
      }`;
    const r = new Float32Array(fps.length);
    new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [r] });
    fps.forEach((f, i) => {
      const l = vtLevel(f, 0, 9);
      expect(r[i]).toBeCloseTo(l, 4);
      if (l > 0 && l < 9) {
        const v = vtVoxel(Math.floor(l));
        expect(v).toBeGreaterThanOrEqual(f * (1 - 1e-9));
        expect(v).toBeLessThan(2 * f);
      }
    });
  });
  test('descent finds the deepest node no finer than the level (brute force)', () => {
    const fx = buildFixture();
    const tw = new VtTwin(fx.twin);
    const rnd = lcg(3);
    for (let i = 0; i < 4000; i++) {
      const p: V3 = [6.4 * (rnd() - 0.5), 6.4 * (rnd() - 0.5), 1.6 * (rnd() - 0.5)];
      const level = Math.floor(rnd() * 4);
      let want = 0xffffffff;
      for (let n = 0; n < fx.tree.count; n++) {
        if (!tw.contains(n, p) || tw.level(n) > level) continue;
        if (want === 0xffffffff || tw.level(n) > tw.level(want)) want = n;
      }
      // Any start node gives the same answer (restart by parent links).
      const start = Math.floor(rnd() * fx.tree.count);
      expect(tw.locate(0, start, p, level)).toBe(want);
      expect(tw.locate(0, 0xffffffff, p, level)).toBe(want);
    }
  });
  test('spans tile each ray front to back without gaps or overlaps', () => {
    const fx = buildFixture();
    const tw = new VtTwin(fx.twin);
    const rnd = lcg(9);
    for (let i = 0; i < 200; i++) {
      const d = [rnd() - 0.5, rnd() - 0.5, 0.3 * (rnd() - 0.5)], l = Math.hypot(...d);
      const r = { o: [3 * (rnd() - 0.5), 3 * (rnd() - 0.5), 0.2 * (rnd() - 0.5)] as V3, d: d.map(x => x / l) as V3, t0: 0, t1: 6, fp0: 1e-4, fpRate: 1e-3 * rnd(), jitter: 0.5 };
      const c = tw.vtBegin(r);
      let t = c.nInst ? c.tIn[0]! : r.t1, n = 0;
      for (;;) {
        const s = tw.vtNext(c, true);
        if (s.n === 0) break;
        expect(s.t0, `ray ${i} span ${n} tIn ${c.tIn} tOut ${c.tOut}`).toBeCloseTo(t, 9);
        expect(s.t1).toBeGreaterThan(s.t0);
        const tm = 0.5 * (s.t0 + s.t1), pl = tw.toLocal(0, r.o.map((o, k) => o + r.d[k]! * tm) as V3);
        expect(tw.contains(s.node[0]!, pl)).toBe(true);
        t = s.t1;
        n++;
      }
      if (c.nInst) expect(Math.min(c.tOut[0]!, r.t1), `ray ${i} spans ${n} tIn ${c.tIn}`).toBeCloseTo(t, 6);
      expect(n).toBeLessThan(200);
    }
  });
});
