import { describe, expect, test } from 'vitest';
import { gamerFormula, gamerLutR16 } from '../../../../../../src/makers/galaxy/physics/dust/gamer-lut';
import { defaultDustFieldParams, dustField, type DustFieldParams } from '../../../../../../src/makers/galaxy/physics/dust/field';
import {
  gamerMeanKey, gamerRow, gamerTable, GAMER_BANDS, GAMER_DEFAULTS, GAMER_LACUNARITY, GAMER_OCTAVE_RMS, GAMER_ROTATIONS, LUT_N, LUT_NA, LUT_ZMAX, gamerG, gamerLogPhi, gamerMean,
  gamerNoise, gamerSum, gamerT, gamerBandOf, gamerLengthMass, gamerWeights, RG,
} from '../../../../../../src/makers/galaxy/physics/dust/gamer';

const P: DustFieldParams = defaultDustFieldParams(4.737963903587083);
const G = GAMER_DEFAULTS;

function lcg(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

describe('GAMER dust field', () => {
  test('LUT band count and octave lacunarity hold', () => {
    expect(LUT_NA).toBe(GAMER_BANDS);
    expect(1.04 * Math.min(...GAMER_LACUNARITY)).toBeGreaterThanOrEqual(1);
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

  test('E[Phi] = 1 within 0.2% per band and in total at every footprint, through the f16 LUT', () => {
    const f16 = (h: number) => { const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023; return e === 0 ? s * m * 2 ** -24 : s * (1 + m / 1024) * 2 ** (e - 15); };
    const fresh = gamerLutR16();
    const lut = Float64Array.from(fresh, f16);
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
    expect(gamerFormula({ ...GAMER_DEFAULTS, floor: .11 })).not.toBe(gamerFormula());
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
  const baked = (await import('../../../../../../src/makers/galaxy/physics/data/gamer/mean.json')).default;
  for (let b = 0; b < GAMER_BANDS; b++) {
    const g = gamerBandOf(GAMER_DEFAULTS, b), table = gamerTable(g, 2, b);
    expect(baked.of[b]).toBe(gamerMeanKey(g, 2));
    table.measured().forEach((m, j) => { expect(baked.mean[b]![j]! / m).toBeCloseTo(1, 9); expect(table.lnMean[j]).toBe(Math.log(baked.mean[b]![j]!)); });
    for (const su of [0, .1, .6, 1]) { const row = gamerRow(g, su); for (const i of [0, 9, 80, 300, 600]) expect(row[i]).toBeCloseTo(Math.log(gamerG(i * i * RG, su, g)), 10); }
  }
}, 60_000);
