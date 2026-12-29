import { describe, expect, test, vi } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import field from '../../src/shaders/photometric/dust-field.wgsl?raw';
import { readFileSync } from 'node:fs';
import { digest, gamerFormula, gamerLutR16, GAMER_LUT_ASSET_PARAMS } from '../../src/photometric/physics/dust/gamer-lut';
import { dustAnchor } from '../../src/photometric/physics/dust/anchor';
import { anchorWgsl } from './anchor-wgsl';
import { defaultDustFieldParams, dustField, dustFieldUniform, type DustFieldParams } from '../../src/photometric/physics/dust/field';
import {
  gamerMeanKey, gamerRow, gamerTable, GAMER_BANDS, GAMER_DEFAULTS, GAMER_LANES, GAMER_LACUNARITY, GAMER_OCTAVE_RMS, GAMER_ROTATIONS, LUT_N, LUT_NA, LUT_ZMAX, gamerG, gamerLogPhi, gamerLutCoord, gamerMean,
  gamerNoise, gamerSum, gamerT, gamerBandOf, gamerLengthMass, gamerWeights, RG,
} from '../../src/photometric/physics/dust/gamer';

const P: DustFieldParams = defaultDustFieldParams(4.737963903587083);
const G = GAMER_DEFAULTS;

// The LUT is a texture; the interpreter cannot sample one. This stub returns
// the clamped coordinate, so gamer_ln_phi = u checks the mapping exactly.
const STUB_WGSL = `fn dust_mid(mid: f32) -> f32 { return mid; }
fn dust_rise() -> f32 { return 0.0; }
fn dust_tile(u: vec3f, lod: f32) -> vec4f { return vec4f(u, 0.0); }`;

function runWgsl(body: (i: number) => string, n: number) {
  const u = Array.from(dustFieldUniform(P, G));
  const v4 = (o: number) => `vec4f(${u.slice(o, o + 4).map(x => x.toExponential(9)).join(', ')})`;
  const code = `${field}
    ${STUB_WGSL}
    fn dust_shear(r: f32, dr: f32) -> vec2f { return dust_log_spiral_shear(r); }
    ${anchorWgsl(dustAnchor(u, null, [0, 0, 0]))}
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

  test('gamer_ln_phi reads the LUT at the CPU coordinate', () => {
    const cases: [number, number, number][] = [[0, 0.5, 0], [0.7, 0.1, 1], [3.2, 0.9, 2], [12, 0.3, 3], [0.05, 0.002, 0]];
    const gpu = runWgsl(i => { const c = cases[i]!; return `result[${2 * i}] = gamer_ln_phi(vec2f(${c[0]}, ${c[1]}), ${c[2]}u);`; }, cases.length);
    cases.forEach((c, i) => {
      const [u] = gamerLutCoord({ zr: c[0], su: c[1] }, c[2]);
      const lo = 0.5 / LUT_N;
      expect(gpu[2 * i]).toBeCloseTo(Math.min(1 - lo, Math.max(lo, u)), 5);
    });
    expect(LUT_NA).toBe(GAMER_BANDS);
  });

  test('the first unresolved octave bounds the whole band at the shader cutoff', () => {
    expect(1.04 * Math.min(...GAMER_LACUNARITY)).toBeGreaterThanOrEqual(1);
    const gpu = runWgsl(() => `
      let p = vec3f(0.6, -0.4, 0.01);
      let fp = u_dust_field.scale.x * 0.5 / dust_frame(p).w;
      let phi = dust_pair(p, vec2f(fp, 2.0 * fp));
      result[0] = phi.x;
      result[1] = phi.y;
    `, 1);
    expect([...gpu]).toEqual([1, 1]);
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
      for (let x = -6; x <= 6; x += 0.004) { const e = Math.exp(-0.5 * x * x); s += e * gamerG(sr * x, su, G) / m; w += e; } // one Gaussian sum a band
      expect(s / w).toBeCloseTo(1, 3);
    }
    expect(gamerG(0, 1e-6, G)).toBeCloseTo(gamerT(0, G), 6);
  });

  test('unit mean of every band and of the field at every footprint, and exactly 1 when unresolved', () => {
    // Bands are independent, so the product of unit-mean bands has unit mean;
    // its heavy-tailed sampling error (3.5% at fp 0 over 40k points) is
    // larger than any single band's, so the product is held to 3 sigma.
    const r = lcg(7);
    const pts = Array.from({ length: 40000 }, () => [(r() - 0.5) * 600, (r() - 0.5) * 600, (r() - 0.5) * 0.05] as const);
    const stat = (v: number[]) => { const m = v.reduce((a, b) => a + b, 0) / v.length; return { m, se: Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length / v.length) }; };
    for (const fp of [0, 1e-4, 1e-3, 1e-2, 3e-2]) {
      const bands = Array.from({ length: GAMER_BANDS }, () => [] as number[]), all: number[] = [];
      for (const p of pts) {
        let t = 0;
        gamerSum(P, G, p, fp).forEach((b, k) => { const v = Math.exp(gamerLogPhi(b, gamerBandOf(G, k), 2, k)); bands[k]!.push(v); t += Math.log(v); });
        all.push(Math.exp(t));
      }
      for (const v of bands) { const { m, se } = stat(v); expect(Math.abs(m - 1)).toBeLessThan(Math.max(0.02, 3 * se)); }
      const { m, se } = stat(all);
      expect(Math.abs(m - 1)).toBeLessThan(3 * se + 1e-3);
      expect(m).toBeCloseTo(stat(pts.map(p => dustField(P, null, p, fp))).m, 6);
    }
    expect(dustField(P, null, [0.3, -0.2, 0], 1e3)).toBeCloseTo(1, 5);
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
    // The cascade resolves a band of filaments per decade, so the largest\n    // slope is higher than the single sum's (34 vs 18); continuity is the\n    // step independence below, which a jump would break.\n    expect(coarse).toBeLessThan(40);
    expect(fine).toBeLessThan(1.3 * coarse);
    void r;
  });

  test('E[Phi] = 1 within 0.2% per band and in total at every footprint, through the shipped LUT as the shader reads it', () => {
    // Exact, not sampled: the distribution of each band's pair of sums is known
    // from its octaves (gamerLengthMass), so the mean of
    // exp(read) is a quadrature with no Monte Carlo error. The read is the
    // shader's: f16 texels, bilinear in (u, sigma_u) between rows as well as on them.
    const f16 = (h: number) => { const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023; return e === 0 ? s * m * 2 ** -24 : s * (1 + m / 1024) * 2 ** (e - 15); };
    const lut = Float64Array.from(new Uint16Array(readFileSync(new URL('../../src/photometric/physics/data/gamer-lut.r16f', import.meta.url)).buffer.slice(0)), f16);
    const read = (zr: number, su: number, b: number) => {
      const u = Math.sqrt(Math.min(Math.abs(zr), LUT_ZMAX) / LUT_ZMAX);
      const x = Math.min(LUT_N - 1, Math.max(0, u * LUT_N - 0.5)), y = Math.min(LUT_N - 1, Math.max(0, su * (LUT_N - 1)));
      const i = Math.min(LUT_N - 2, Math.floor(x)), j = Math.min(LUT_N - 2, Math.floor(y)), fx = x - i, fy = y - j;
      const at = (ii: number, jj: number) => lut[ii + LUT_N * (jj + LUT_N * b)]!;
      return (1 - fy) * ((1 - fx) * at(i, j) + fx * at(i + 1, j)) + fy * ((1 - fx) * at(i, j + 1) + fx * at(i + 1, j + 1));
    };
    let worst = 0;
    for (let e = -5; e <= 0; e += 0.1) {
      let prod = 1;
      for (let b = 0; b < GAMER_BANDS; b++) {
        const { sums, su } = gamerWeights(G, 2, b, 10 ** e);
        if (su >= 1) continue;
        const m = gamerLengthMass(sums).reduce((s, v, i) => s + (v > 0 ? v * Math.exp(read(i * i * RG, su, b)) : 0), 0);
        expect(Math.abs(m - 1)).toBeLessThan(2e-3);
        prod *= m;
      }
      worst = Math.max(worst, Math.abs(prod - 1));
    }
    expect(worst).toBeLessThan(2e-3);
  });

  test('the shipped LUT asset is the bake of the calibrated parameters', () => {
    const meta = JSON.parse(readFileSync(new URL('../../src/photometric/physics/data/gamer-lut.json', import.meta.url), 'utf8'));
    expect(meta).toEqual({ ...GAMER_LUT_ASSET_PARAMS, formula: gamerFormula(), table: digest(new Uint8Array(gamerLutR16().buffer)) });
    // Another transform must give another name.
    expect(gamerFormula({ ...GAMER_DEFAULTS, floor: .11 })).not.toBe(gamerFormula());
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

test('ships the means of the filter as they are measured, and makes a row as gamerG gives it', async () => {
  const baked = (await import('../../src/photometric/physics/data/gamer-mean.json')).default;
  for (let b = 0; b < GAMER_BANDS; b++) {
    const g = gamerBandOf(GAMER_DEFAULTS, b), table = gamerTable(g, 2, b);
    expect(baked.of[b]).toBe(gamerMeanKey(g, 2));
    table.measured().forEach((m, j) => { expect(baked.mean[b]![j]! / m).toBeCloseTo(1, 9); expect(table.lnMean[j]).toBe(Math.log(baked.mean[b]![j]!)); });
    for (const su of [0, .1, .6, 1]) { const row = gamerRow(g, su); for (const i of [0, 9, 80, 300, 600]) expect(row[i]).toBeCloseTo(Math.log(gamerG(i * i * RG, su, g)), 10); }
  }
}, 60_000);

test('ships the means of the second noise too, so that no galaxy measures them', async () => {
  const { lanes } = (await import('../../src/photometric/physics/data/gamer-mean.json')).default;
  for (let b = 0; b < GAMER_BANDS; b++) {
    const g = gamerBandOf(GAMER_LANES, b), table = gamerTable(g, 2, b), own = vi.spyOn(table, 'measured');
    expect(lanes.of[b]).toBe(gamerMeanKey(g, 2));
    lanes.mean[b]!.forEach((m, j) => expect(table.lnMean[j]).toBe(Math.log(m)));
    expect(own).not.toHaveBeenCalled(); own.mockRestore();
    table.measured().forEach((m, j) => expect(lanes.mean[b]![j]! / m).toBeCloseTo(1, 9));
  }
  // The first band summed as lines is another noise, whatever its other numbers are.
  const other = gamerTable({ ...gamerBandOf(GAMER_LANES, 0), sheets: 0 }, 2, 0), asked = vi.spyOn(other, 'measured').mockReturnValue(lanes.mean[0]!);
  void other.lnMean; expect(asked).toHaveBeenCalledOnce(); asked.mockRestore();
}, 60_000);
