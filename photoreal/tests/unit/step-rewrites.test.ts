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
  gamerLogPhi,
  gamerLut,
  gamerLutRowRead,
  gamerNoise,
  gamerNoiseFast,
  gamerOctaveCdf,
  gamerSum,
} from '../../src/photometric/physics/dust/gamer';

function lcg(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

describe('step-rewrites verification', () => {
  test('Item 4: sheet_fast conserves unit integral and fixes tail cancellation', () => {
    const fn = stellarField.match(/fn sheet_fast[\s\S]*?\n\}/)![0];
    for (const dz of [0.005, 0.01, 0.05, 0.25]) {
      const code = `${fn}
@group(0) @binding(0) var<storage, read_write> result: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let dz = ${dz};
  result[gid.x] = dz * sheet_fast((f32(gid.x) - 63.75) * dz, 0.02, dz);
}`;
      const result = new Float32Array(128);
      new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 128, { 0: [result] });
      expect(result.reduce((a, b) => a + b)).toBeCloseTo(1, 4);
    }
    // Tail accuracy at z = 8h where base f32 tanh cancels badly
    const tailCode = `${fn}
@group(0) @binding(0) var<storage, read_write> result: array<f32>;
@compute @workgroup_size(1) fn main() {
  result[0] = sheet_fast(8.0, 1.0, 0.01);
}`;
    const tail = new Float32Array(1);
    new WgslExec(new WgslParser().parse(tailCode)).dispatchWorkgroups('main', 1, { 0: [tail] });
    const exact = (Math.sinh(0.01) / (Math.cosh(7.995) * Math.cosh(8.005))) / 0.02;
    expect(Math.abs(tail[0]! - exact) / exact).toBeLessThan(1e-4);
  });

  test('Item 9: fast triple32 GAMER hash octave CDF, LUT refit, and dust mass/statistics agree within 1%', () => {
    // 1. Compare single-octave CDF and RMS (4M samples each inside gamerOctaveCdf)
    const cdfBase = gamerOctaveCdf(false);
    const cdfFast = gamerOctaveCdf(true);
    let maxCdfDiff = 0;
    for (let i = 0; i < cdfBase.length; i++) {
      maxCdfDiff = Math.max(maxCdfDiff, Math.abs(cdfFast[i]! - cdfBase[i]!));
    }
    expect(maxCdfDiff).toBeLessThan(0.002);

    // 2. Compare re-fitted LUT against base LUT
    const lutBase = gamerLut(GAMER_DEFAULTS, 2, LUT_N, LUT_NA, false);
    const lutFast = gamerLut(GAMER_DEFAULTS, 2, LUT_N, LUT_NA, true);
    let maxLutDiff = 0;
    let rmsLutDiff = 0;
    let count = 0;
    for (let i = 0; i < lutBase.length; i += 4) {
      const d = Math.abs(lutFast[i]! - lutBase[i]!);
      maxLutDiff = Math.max(maxLutDiff, d);
      rmsLutDiff += d * d;
      count++;
    }
    rmsLutDiff = Math.sqrt(rmsLutDiff / count);
    console.log(`Item 9 CDF max diff=${maxCdfDiff.toExponential(3)}, LUT max diff=${maxLutDiff.toExponential(3)}, LUT rms diff=${rmsLutDiff.toExponential(3)}`);
    expect(maxLutDiff).toBeLessThan(0.01); // < 1% in ln(Phi) across all 64x64x4 entries

    // 3. Compare single-octave RMS and kurtosis directly
    const r0 = lcg(19);
    let sB = 0, s2B = 0, s4B = 0, sF = 0, s2F = 0, s4F = 0;
    const N = 200000;
    for (let i = 0; i < N; i++) {
      const x = 997 * r0(), y = 997 * r0(), z = 997 * r0();
      const b = gamerNoise(x, y, z);
      const f = gamerNoiseFast(x, y, z);
      sB += b; s2B += b * b; s4B += b ** 4;
      sF += f; s2F += f * f; s4F += f ** 4;
    }
    const rmsB = Math.sqrt(s2B / N - (sB / N) ** 2);
    const rmsF = Math.sqrt(s2F / N - (sF / N) ** 2);
    const kurtB = (s4B / N) / (rmsB ** 4);
    const kurtF = (s4F / N) / (rmsF ** 4);
    console.log(`Item 9 octave stats: base rms=${rmsB.toFixed(5)} kurt=${kurtB.toFixed(4)} | fast rms=${rmsF.toFixed(5)} kurt=${kurtF.toFixed(4)}`);
    expect(Math.abs(rmsF - GAMER_OCTAVE_RMS) / GAMER_OCTAVE_RMS).toBeLessThan(0.01);
    expect(Math.abs(rmsF - rmsB) / rmsB).toBeLessThan(0.01);
    expect(Math.abs(kurtF - kurtB) / kurtB).toBeLessThan(0.01);

    // 4. Compare dust mass E[Phi] and log-density std using shipped/base LUT across footprints
    const P = defaultDustFieldParams(4.737963903587083);
    const r1 = lcg(77);
    const pts = Array.from({ length: 60000 }, () => [(r1() - 0.5) * 600, (r1() - 0.5) * 600, (r1() - 0.5) * 0.05] as const);
    const evalLut = (lut: Float32Array, zr: number, su: number, band: number) => {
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
      let mB = 0, mF = 0, mFRefit = 0;
      let lB = 0, l2B = 0, lF = 0, l2F = 0;
      for (const p of pts) {
        const sb = gamerSum(P, GAMER_DEFAULTS, p, fp, undefined, false);
        const sf = gamerSum(P, GAMER_DEFAULTS, p, fp, undefined, true);
        let tb = 0, tf = 0, tfr = 0;
        for (let b = 0; b < GAMER_BANDS; b++) {
          tb += gamerLogPhi(sb[b]!, { ...GAMER_DEFAULTS, alpha: gamerBandAlpha(GAMER_DEFAULTS, b) }, 2, b);
          tf += evalLut(lutBase, sf[b]!.zr, sf[b]!.su, b);
          tfr += evalLut(lutFast, sf[b]!.zr, sf[b]!.su, b);
        }
        const pb = Math.exp(tb), pf = Math.exp(tf), pfr = Math.exp(tfr);
        mB += pb; mF += pf; mFRefit += pfr;
        lB += tb; l2B += tb * tb; lF += tf; l2F += tf * tf;
      }
      const meanB = mB / pts.length, meanF = mF / pts.length, meanFR = mFRefit / pts.length;
      const sdB = Math.sqrt(Math.max(0, l2B / pts.length - (lB / pts.length) ** 2));
      const sdF = Math.sqrt(Math.max(0, l2F / pts.length - (lF / pts.length) ** 2));
      console.log(`Item 9 fp=${fp}: E[Phi] base=${meanB.toFixed(4)} fast(shippedLUT)=${meanF.toFixed(4)} fast(refitLUT)=${meanFR.toFixed(4)} | std(lnPhi) base=${sdB.toFixed(4)} fast=${sdF.toFixed(4)}`);
      expect(Math.abs(meanF - 1)).toBeLessThan(0.01);
      expect(Math.abs(meanFR - 1)).toBeLessThan(0.01);
      if (sdB > 1e-6) expect(Math.abs(sdF - sdB) / sdB).toBeLessThan(0.01);
      else expect(sdF).toBeLessThan(1e-6);
    }
  }, 60000);
});
