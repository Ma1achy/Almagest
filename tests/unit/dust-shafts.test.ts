// Shafts of light in the dust (gpu/dust-shafts.ts): the map's directions, the choice of sources, and that unset they change nothing.
import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { chooseSources, shaftText, SHAFT_CELLS, SHAFT_FINE, SHAFT_MOST, SHAFT_RADII, SHAFT_SIDE } from '../../src/photometric/gpu/dust-shafts';
import { DustVolume } from '../../src/photometric/dust-volume';
import { makeDefaultObs } from '../../src/session/defaults';
import shafts from '../../src/shaders/photometric/dust-shafts.wgsl?raw';
import march from '../../src/shaders/photometric/volume/hii-march.wgsl?raw';
import front from '../../src/shaders/photometric/volume/hii-front.wgsl?raw';

const body = (text: string, name: string) => { const i = text.indexOf(`fn ${name}(`); return text.slice(i, text.indexOf('\n}', i) + 2); };

describe('shafts of light in the dust', () => {
  it('are off unless asked for, with the cells of the regions as they were', () => {
    expect(makeDefaultObs().dustShafts).toBeUndefined();
    const v = new DustVolume(); v.setShafts(0);
    expect(v.regionCells).toMatchObject({ cells: 48, slices: 128 });
    expect((v as unknown as { shafts: unknown }).shafts).toBeNull();
  });
  it('replace one depth of the march text and leave the rest', () => {
    const text = shaftText(march);
    expect(text.replace(`\n${shafts}`, '').replace('sh_depth(row, pos / r, r, lit, reach, kappa * max(r - lit, 0.0))', 'kappa * max(r - lit, 0.0)')).toBe(march);
    expect(() => shaftText('no such light')).toThrow();
    const said = (n: string) => Number(shafts.match(new RegExp(`const ${n}: \\w+ = ([\\d.]+)`))![1]);
    expect([said('SH_SIDE'), said('SH_RADII'), said('SH_FINE')]).toEqual([SHAFT_SIDE, SHAFT_RADII, SHAFT_FINE]);
    expect(SHAFT_MOST * SHAFT_RADII).toBeLessThanOrEqual(2048);
    expect(SHAFT_CELLS.cells * SHAFT_CELLS.slices).toBeGreaterThan(48 * 128);
  });
  it('have directions that come back, over the fold too', () => {
    const side = SHAFT_SIDE + 2, picks = [[1, 1], [32, 32], [64, 64], [1, 40], [50, 3], [33, 64], [20, 21], [64, 1], [0, 10], [65, 30], [12, 0], [40, 65]];
    const code = `const SH_SIDE: f32 = 64.0;\n${body(shafts, 'sh_dir')}\n${body(front, 'hii_oct')}\n@group(0) @binding(0) var<storage, read> inp: array<vec2f>;
@group(0) @binding(1) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) g: vec3<u32>) { let d = sh_dir(inp[g.x]); out[2u * g.x] = vec4f(d, 0.0); out[2u * g.x + 1u] = vec4f(hii_oct(d) * SH_SIDE + 0.5, 0.0, 0.0); }`;
    const inp = new Float32Array(picks.flat()), out = new Float32Array(8 * picks.length), exec = new WgslExec(new WgslParser().parse(code));
    exec.dispatchWorkgroups('main', [picks.length, 1, 1], { 0: { 0: inp, 1: out } });
    picks.forEach(([x, y], i) => {
      const d = out.subarray(8 * i, 8 * i + 3), back = out.subarray(8 * i + 4, 8 * i + 6);
      expect(Math.hypot(...d)).toBeCloseTo(1, 5);
      const inside = (v: number) => v >= 1 && v <= side - 2;
      if (inside(x!) && inside(y!)) { expect(back[0]).toBeCloseTo(x!, 3); expect(back[1]).toBeCloseTo(y!, 3); }
      else {
        // A texel of the border stands where the map goes on: mirrored along the same edge.
        const w = (a: number, b: number) => a < 1 ? [1, 65 - b] : a > 64 ? [64, 65 - b] : null, m = w(x!, y!) ?? [...w(y!, x!)!].reverse();
        expect(back[0]).toBeCloseTo(m[0]!, 3); expect(back[1]).toBeCloseTo(m[1]!, 3);
      }
    });
  });
  it('let no source come or go at once', () => {
    const all = (last: number) => [5, 4, 3, last].map((score, seat) => ({ of: {}, seat, score }));
    expect(chooseSources(all(1), 8).map(s => s.share)).toEqual([1, 1, 1, 1]);
    const at = (last: number) => Object.fromEntries(chooseSources(all(last), 3).map(s => [s.seat, s.share]));
    expect(at(1)).toEqual({ 0: 1, 1: 1, 2: 1 });
    // Where the third and the fourth change places both count for nothing.
    expect(at(2.99)[2]).toBeLessThan(.001); expect(at(3.01)[3]).toBeLessThan(.001);
    expect(chooseSources([], 4)).toEqual([]);
  });
});
