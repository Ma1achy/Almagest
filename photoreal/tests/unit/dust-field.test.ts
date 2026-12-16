import { describe, expect, test } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import field from '../../src/shaders/photometric/dust-field.wgsl?raw';
import { readFileSync } from 'node:fs';
import { gamerLutR16, GAMER_LUT_ASSET_PARAMS } from '../../src/photometric/physics/dust/gamer-lut';
import { defaultDustFieldParams, dustField, dustFieldUniform, type DustFieldParams } from '../../src/photometric/physics/dust/field';
import {
  GAMER_DEFAULTS, GAMER_OCTAVE_RMS, GAMER_ROTATIONS, LUT_N, LUT_NA, gamerG, gamerLutCoord, gamerMean, gamerNoise, gamerT,
} from '../../src/photometric/physics/dust/gamer';

const P: DustFieldParams = defaultDustFieldParams(4.737963903587083);
const G = GAMER_DEFAULTS;

// The LUT is a texture; the interpreter cannot sample one. This stub returns
// the clamped coordinate, so gamer_phi = exp(u) checks the mapping exactly.
const STUB_WGSL = `fn dust_tile(u: vec3f, lod: f32) -> vec4f { return vec4f(u, 0.0); }`;

function runWgsl(body: (i: number) => string, n: number) {
  const u = Array.from(dustFieldUniform(P, G));
  const v4 = (o: number) => `vec4f(${u.slice(o, o + 4).map(x => x.toExponential(9)).join(', ')})`;
  const code = `${field}
    ${STUB_WGSL}
    fn dust_shear(r: f32) -> vec2f { return dust_log_spiral_shear(r); }
    const u_dust_field = DustFieldParams(${v4(0)}, ${v4(4)}, ${v4(8)}, array<vec4f, 4>(${v4(12)}, ${v4(16)}, ${v4(20)}, ${v4(24)}), ${v4(28)});
    @group(0) @binding(0) var<storage, read_write> result: array<f32>;
    @compute @workgroup_size(1) fn main() {
      ${Array.from({ length: n }, (_, i) => body(i)).join('\n')}
    }`;
  const result = new Float32Array(2 * n);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [result] });
  return result;
}

function lcg(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

describe('GAMER dust field', () => {
  // gamer_hash relies on u32 wrap-around, which the WGSL interpreter does
  // not implement (its products overflow to doubles); hash, noise and
  // gamer_sum parity is checked on a real GPU by tests/dust-gamer.spec.ts.

  test('gamer_phi reads the LUT at the CPU coordinate', () => {
    const cases: [number, number, number][] = [[0, 0.5, 2.4], [0.7, 0.1, 2.4], [-3.2, 0.9, 1.1], [12, 0.3, 4.2], [0.05, 0.002, 2.4]];
    const gpu = runWgsl(i => { const c = cases[i]!; return `result[${2 * i}] = log(gamer_phi(vec2f(${c[0]}, ${c[1]}), ${c[2]}));`; }, cases.length);
    cases.forEach((c, i) => {
      const [u] = gamerLutCoord({ zr: c[0], su: c[1] }, c[2]);
      const lo = 0.5 / LUT_N;
      expect(gpu[2 * i]).toBeCloseTo(Math.min(1 - lo, Math.max(lo, u)), 5);
    });
    expect(LUT_NA).toBe(16);
  });

  test('single-octave rms is measured, not assumed', () => {
    const r = lcg(11);
    let s = 0, s2 = 0;
    const n = 200000;
    for (let i = 0; i < n; i++) { const v = gamerNoise(997 * r(), 997 * r(), 997 * r()); s += v; s2 += v * v; }
    expect(Math.abs(s / n)).toBeLessThan(0.003);
    expect(Math.sqrt(s2 / n - (s / n) ** 2)).toBeCloseTo(GAMER_OCTAVE_RMS, 2);
  });

  test('filter keeps unit mean for every unresolved fraction (exact, Gaussian closure)', () => {
    const m = gamerMean(G);
    for (const su of [0.02, 0.2, 0.5, 0.8, 0.98]) {
      const sr = Math.sqrt(1 - su * su);
      let s = 0, w = 0;
      for (let x = -6; x <= 6; x += 0.004) { const e = Math.exp(-0.5 * x * x); s += e * gamerG(sr * x, su, G) / m; w += e; }
      expect(s / w).toBeCloseTo(1, 3);
    }
    expect(gamerG(0, 1e-6, G)).toBeCloseTo(gamerT(0, G), 6);
  });

  test('unit mean of the real field at every footprint, and exactly 1 when unresolved', () => {
    const r = lcg(7);
    const pts = Array.from({ length: 40000 }, () => [(r() - 0.5) * 600, (r() - 0.5) * 600, (r() - 0.5) * 0.05] as const);
    for (const fp of [0, 1e-4, 1e-3, 1e-2, 3e-2]) {
      let s = 0;
      for (const p of pts) s += dustField(P, null, p, fp);
      expect(s / pts.length).toBeGreaterThan(0.98);
      expect(s / pts.length).toBeLessThan(1.02);
    }
    expect(dustField(P, null, [0.3, -0.2, 0], 1e3)).toBeCloseTo(1, 6);
  });

  test('zooming changes density continuously (no popping)', () => {
    // A jump would not shrink with the step; a continuous field does. Bound
    // the slope d ln(phi) / d log10(footprint) and check it is step-independent.
    const r = lcg(5);
    const slope = (step: number) => {
      let worst = 0;
      const rr = lcg(5);
      for (let t = 0; t < 40; t++) {
        const p = [(rr() - 0.5) * 4, (rr() - 0.5) * 4, (rr() - 0.5) * 0.05] as const;
        let prev = dustField(P, null, p, 1e-6);
        for (let e = -6 + step; e <= -1; e += step) {
          const v = dustField(P, null, p, 10 ** e);
          worst = Math.max(worst, Math.abs(Math.log(v / prev)) / step);
          prev = v;
        }
      }
      return worst;
    };
    const coarse = slope(0.02), fine = slope(0.005);
    console.log(`zoom slope max: coarse ${coarse.toFixed(2)}, fine ${fine.toFixed(2)} per decade`);
    expect(coarse).toBeLessThan(30);
    expect(fine).toBeLessThan(1.3 * coarse);
    void r;
  });

  test('the shipped LUT asset is the bake of the calibrated parameters', () => {
    const meta = JSON.parse(readFileSync(new URL('../../src/photometric/physics/data/gamer-lut.json', import.meta.url), 'utf8'));
    expect(meta).toEqual(GAMER_LUT_ASSET_PARAMS);
    const asset = new Uint16Array(readFileSync(new URL('../../src/photometric/physics/data/gamer-lut.r16f', import.meta.url)).buffer.slice(0));
    const fresh = gamerLutR16();
    expect(asset.length).toBe(fresh.length);
    let diff = 0;
    for (let i = 0; i < fresh.length; i++) if (asset[i] !== fresh[i]) diff++;
    expect(diff).toBe(0);
  }, 60000);

  test('each octave matrix is a rotation', () => {
    for (const M of GAMER_ROTATIONS) {
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
        const dot = M[3 * a]! * M[3 * b]! + M[3 * a + 1]! * M[3 * b + 1]! + M[3 * a + 2]! * M[3 * b + 2]!;
        expect(dot).toBeCloseTo(a === b ? 1 : 0, 12);
      }
    }
  });
});
