import { describe, expect, test } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import traverse from '../../../../src/engine/render/volume/shaders/vt-traverse.wgsl?raw';
import { CLIPMAP_CELL } from '../../../../src/universe/web/clipmap';
import { encodeCellKey53, vtCellSize, vtLevel, vtRootLevel, vtVoxel } from '../../../../src/universe/web/lattice';

describe('vt lattice', () => {
  test('cell and voxel edges extend the starfield lattice upward', () => {
    expect(vtCellSize(1)).toBe(CLIPMAP_CELL);
    expect(vtCellSize(0)).toBe(2 * CLIPMAP_CELL);
    expect(vtVoxel(3)).toBeCloseTo(CLIPMAP_CELL / 4 / 16, 12);
    expect(vtRootLevel(3.2)).toBe(0);
    expect(vtRootLevel(0.5)).toBe(1);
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
  test('keeps footprint selection and the component limit with their only callers on the processor', () => {
    expect(traverse).not.toMatch(/\b(vt_level|vt_max_level|VT_MAX_COMP)\b/);
    for (const root of [-3, 0, 2]) {
      expect(vtLevel(vtVoxel(root) * 2, root, 9)).toBe(root);
      expect(vtLevel(0, root, 9)).toBe(9);
      for (let level = root; level < 9; level += .25) expect(vtLevel(vtVoxel(0) * 2 ** -level, root, 9)).toBeCloseTo(level, 12);
    }
  });
  test('the chosen voxel spans one to two footprints on the shader lattice', () => {
    const fps = [1e-6, 3e-5, 1e-4, 7e-4, 2e-3, 0.01, 0.05, 0.2, 1];
    const code = `${traverse.replace(/^@group.*$/gm, '')}
      @group(0) @binding(0) var<storage, read_write> r: array<f32>;
      @compute @workgroup_size(1) fn main() {
        ${fps.map((f, i) => `r[${i}] = vt_edge(${Math.floor(vtLevel(f, 0, 9))}) / VT_INTERIOR;`).join('\n')}
      }`;
    const r = new Float32Array(fps.length);
    new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [r] });
    fps.forEach((f, i) => {
      const l = vtLevel(f, 0, 9);
      expect(r[i]! / vtVoxel(Math.floor(l))).toBeCloseTo(1, 6);
      if (f >= vtVoxel(0)) expect(l).toBe(0);
      else if (f <= vtVoxel(9)) expect(l).toBe(9);
      else expect(r[i]! / f).toBeCloseTo(2 ** (l - Math.floor(l)), 5);
      if (l > 0 && l < 9) {
        const v = vtVoxel(Math.floor(l));
        expect(v).toBeGreaterThanOrEqual(f * (1 - 1e-9));
        expect(v).toBeLessThan(2 * f);
      }
    });
  });
});
