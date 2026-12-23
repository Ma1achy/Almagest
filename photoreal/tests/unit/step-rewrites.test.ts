import { describe, expect, test } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import stellarField from '../../src/shaders/photometric/stellar-field.wgsl?raw';
import { defaultDustFieldParams } from '../../src/photometric/physics/dust/field';
import {
  GAMER_BANDS,
  GAMER_DEFAULTS,
  GAMER_OCTAVE_RMS,
  LUT_N,
  LUT_NA,
  gamerBandAlpha,
  gamerLevel,
  gamerLogPhi,
  gamerLut,
  gamerLutRowRead,
  gamerNoise,
  gamerSum,
} from '../../src/photometric/physics/dust/gamer';

function lcg(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

describe('step-rewrites verification', () => {
  test('Item 4: sheet conserves unit integral and fixes tail cancellation', () => {
    const fn = stellarField.match(/fn sheet\([\s\S]*?\n\}/)![0];
    for (const dz of [0.005, 0.01, 0.05, 0.25]) {
      const code = `${fn}
@group(0) @binding(0) var<storage, read_write> result: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let dz = ${dz};
  result[gid.x] = dz * sheet((f32(gid.x) - 63.75) * dz, 0.02, dz);
}`;
      const result = new Float32Array(128);
      new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 128, { 0: [result] });
      expect(result.reduce((a, b) => a + b)).toBeCloseTo(1, 4);
    }
    // Tail accuracy at z = 8h where base f32 tanh cancels badly
    const tailCode = `${fn}
@group(0) @binding(0) var<storage, read_write> result: array<f32>;
@compute @workgroup_size(1) fn main() {
  result[0] = sheet(8.0, 1.0, 0.01);
}`;
    const tail = new Float32Array(1);
    new WgslExec(new WgslParser().parse(tailCode)).dispatchWorkgroups('main', 1, { 0: [tail] });
    const exact = (Math.sinh(0.01) / (Math.cosh(7.995) * Math.cosh(8.005))) / 0.02;
    expect(Math.abs(tail[0]! - exact) / exact).toBeLessThan(1e-4);
  });

  test('Item 9: triple32 GAMER hash octave stats, LUT, and dust mass hold', () => {
    const lut = gamerLut(GAMER_DEFAULTS, 2, LUT_N, LUT_NA);
    const r0 = lcg(19);
    let sF = 0, s2F = 0, s4F = 0;
    const N = 200000;
    for (let i = 0; i < N; i++) {
      const x = 997 * r0(), y = 997 * r0(), z = 997 * r0();
      const f = gamerNoise(x, y, z);
      sF += f; s2F += f * f; s4F += f ** 4;
    }
    const rmsF = Math.sqrt(s2F / N - (sF / N) ** 2);
    const kurtF = (s4F / N) / (rmsF ** 4);
    expect(Math.abs(rmsF - GAMER_OCTAVE_RMS) / GAMER_OCTAVE_RMS).toBeLessThan(0.01);
    expect(kurtF).toBeGreaterThan(2.4);
    expect(kurtF).toBeLessThan(2.7);

    const P = defaultDustFieldParams(4.737963903587083);
    const r1 = lcg(77);
    const pts = Array.from({ length: 60000 }, () => [(r1() - 0.5) * 600, (r1() - 0.5) * 600, (r1() - 0.5) * 0.05] as const);
    const evalLut = (zr: number, su: number, band: number) => {
      const y = Math.min(LUT_N - 1, Math.max(0, su * (LUT_N - 1)));
      const j = Math.min(LUT_N - 2, Math.floor(y));
      const f = y - j;
      const row = (jj: number) => {
        const arr = new Float64Array(LUT_N);
        const off = 4 * LUT_N * (jj + LUT_N * band);
        for (let i = 0; i < LUT_N; i++) arr[i] = lut[off + 4 * i]!;
        return arr;
      };
      const a = gamerLutRowRead(row(j), zr, LUT_N);
      const b = gamerLutRowRead(row(j + 1), zr, LUT_N);
      return a + f * (b - a);
    };
    for (const fp of [5e-4, 2e-3, 1e-2, 2.5e-2]) {
      let mF = 0, mF2 = 0, mLut = 0;
      for (const p of pts) {
        const sf = gamerSum(P, GAMER_DEFAULTS, p, fp);
        let tf = 0, tl = 0;
        for (let b = 0; b < GAMER_BANDS; b++) {
          tf += gamerLogPhi(sf[b]!, { ...GAMER_DEFAULTS, alpha: gamerBandAlpha(GAMER_DEFAULTS, b) }, 2, b);
          tl += evalLut(sf[b]!.zr + gamerLevel(GAMER_DEFAULTS, b), sf[b]!.su, b);
        }
        mF += Math.exp(tf);
        mF2 += Math.exp(2 * tf);
        mLut += Math.exp(tl);
      }
      // Phi has a long tail (standard deviation 2.5): allow three standard errors of the mean.
      const mean = mF / pts.length;
      // and 0.1% for the reads between LUT rows, which the level of the first band makes one-sided.
      const tol = 1e-3 + 3 * Math.sqrt(Math.max(0, mF2 / pts.length - mean * mean) / pts.length);
      expect(Math.abs(mean - 1)).toBeLessThan(tol);
      expect(Math.abs(mLut / pts.length - 1)).toBeLessThan(tol);
    }
  }, 60000);
});
