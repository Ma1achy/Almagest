import { describe, expect, test } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import field from '../../src/shaders/photometric/dust-field.wgsl?raw';
import {
  fft3, DUST_OCTAVES, DUST_TILE, OCTAVE_ROTATIONS, bakeDustTile, defaultDustFieldParams, dustField, dustFieldUniform, tileSampler,
  type DustFieldParams, type TileSampler,
} from '../../src/photometric/physics/dust/field';
import { fitSlope, mean, power2, std } from './ism-stats';

// A smooth periodic stub isolates the octave arithmetic from the bake.
const stub: TileSampler = (u, lod) => {
  const a = Math.exp(-0.3 * lod);
  const s = (x: number, y: number, z: number) => Math.sin(2 * Math.PI * x) * Math.cos(2 * Math.PI * (y + 0.3 * z));
  return [1 + 0.5 * a * s(u[0], u[1], u[2]), 1 + 0.4 * a * s(u[1], u[2], u[0]), 1 + 0.3 * a * s(u[2], u[0], u[1]), 0.5 + 0.4 * s(u[0] + u[2], u[1], 0)];
};
const STUB_WGSL = `fn dust_tile(u: vec3f, lod: f32) -> vec4f {
  let a = exp(-0.3 * lod);
  let s0 = sin(6.2831853 * u.x) * cos(6.2831853 * (u.y + 0.3 * u.z));
  let s1 = sin(6.2831853 * u.y) * cos(6.2831853 * (u.z + 0.3 * u.x));
  let s2 = sin(6.2831853 * u.z) * cos(6.2831853 * (u.x + 0.3 * u.y));
  let s3 = sin(6.2831853 * (u.x + u.z)) * cos(6.2831853 * u.y);
  return vec4f(1.0 + 0.5 * a * s0, 1.0 + 0.4 * a * s1, 1.0 + 0.3 * a * s2, 0.5 + 0.4 * s3);
}`;

const P: DustFieldParams = defaultDustFieldParams(4.737963903587083);

function runWgsl(points: [number, number, number, number][]) {
  const u = Array.from(dustFieldUniform(P));
  const v4 = (o: number) => `vec4f(${u.slice(o, o + 4).map(x => x.toFixed(9)).join(', ')})`;
  const code = `${field}
    ${STUB_WGSL}
    fn dust_shear(r: f32) -> vec2f { return dust_log_spiral_shear(r); }
    const u_dust_field = DustFieldParams(${v4(0)}, ${v4(4)}, ${v4(8)});
    @group(0) @binding(0) var<storage, read_write> result: array<f32>;
    @compute @workgroup_size(1) fn main() {
      ${points.map((p, i) => `result[${i}] = dust_field(vec3f(${p[0]}, ${p[1]}, ${p[2]}), ${p[3]});`).join('\n')}
    }`;
  const result = new Float32Array(points.length);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [result] });
  return result;
}

function lcg(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

describe('dust_field', () => {
  test('WGSL matches the CPU twin, rotations included', () => {
    const r = lcg(3);
    const pts: [number, number, number, number][] = [];
    for (let i = 0; i < 12; i++) pts.push([(r() - 0.5) * 4, (r() - 0.5) * 4, (r() - 0.5) * 0.1, 10 ** (-6 + 4 * r())]);
    // Exercise every band even at the smallest period.
    pts.push([0.012, -0.004, 0.003, 0], [0.003, 0.007, -0.002, 0]);
    const gpu = runWgsl(pts);
    pts.forEach((p, i) => expect(gpu[i]).toBeCloseTo(dustField(P, stub, [p[0], p[1], p[2]], p[3]), 2));
    // Each octave matrix is a rotation.
    for (const M of OCTAVE_ROTATIONS) {
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
        const dot = M[3 * a]! * M[3 * b]! + M[3 * a + 1]! * M[3 * b + 1]! + M[3 * a + 2]! * M[3 * b + 2]!;
        expect(dot).toBeCloseTo(a === b ? 1 : 0, 12);
      }
    }
  });

  // Share one bake across the statistical checks.
  const levels = bakeDustTile();
  const tile = tileSampler(levels);

  test('the tile and every mip have unit-mean density channels', () => {
    for (const { n, data } of levels) {
      for (let c = 0; c < 4; c++) {
        let s = 0;
        for (let i = c; i < data.length; i += 4) s += data[i]!;
        expect(s / n ** 3).toBeCloseTo(1, 4);
      }
    }
    expect(levels[0]!.n).toBe(DUST_TILE);
  });

  test('unit mean at every footprint, and exactly 1 when unresolved', () => {
    const r = lcg(11);
    for (const footprint of [1e-6, 1e-4, 1e-3, 1e-2]) {
      let s = 0, s2 = 0;
      const n = 20000;
      for (let i = 0; i < n; i++) {
        const d = dustField(P, tile, [(r() - 0.5) * 4, (r() - 0.5) * 4, (r() - 0.5) * 0.1], footprint);
        s += d; s2 += d * d;
      }
      const m = s / n, se = Math.sqrt((s2 / n - m * m) / n);
      expect(Math.abs(m - 1)).toBeLessThan(Math.max(4 * se, 0.01));
    }
    expect(dustField(P, tile, [0.3, -0.2, 0.01], P.topPeriod)).toBe(1);
  });

  const disc = { ...defaultDustFieldParams(1), shear: 0 };

  test('unit mean on horizontal slices and full-resolution 3D log width', () => {
    const random = lcg(17);
    for (const z of [-0.3, -0.05, 0, 0.05, 0.3]) {
      const d = Float64Array.from({ length: 80000 }, () =>
        dustField(disc, tile, [16 * random() - 8, 16 * random() - 8, z], 0));
      expect(Math.abs(mean(d) - 1)).toBeLessThan(0.06);
    }
    const log = Float64Array.from({ length: 40000 }, () =>
      Math.log(dustField(disc, tile, [16 * random() - 8, 16 * random() - 8, random() - 0.5], 0)));
    console.log('3D sigma_ln', std(log));
    expect(Math.abs(std(log) - 1.9)).toBeLessThan(0.08);
  });

  test.each([4, 8])('no autocorrelation side peak on a %i kpc unsheared disc', span => {
    const n = 512, m = 2 * n, px = span / n;
    const slice = Float64Array.from({ length: n * n }, (_, i) =>
      dustField(disc, tile, [6 + (i % n - n / 2) * px, (Math.floor(i / n) - n / 2) * px, 0], px));
    for (const a of [slice, slice.map(Math.log)]) {
      // Zero-pad before transforming to avoid wraparound. The second
      // power2 gives squared absolute autocorrelation away from zero lag
      // (subtracting the spectral mean changes only the zero lag).
      const data = new Float64Array(m * m), mu = mean(a);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) data[i + m * j] = a[i + n * j]! - mu;
      const power = power2({ data, nx: m, ny: m });
      const ac = power2({ data: power, nx: m, ny: m });
      let peak = 0;
      const norm = mean(power);
      expect(norm).toBeGreaterThan(0);
      for (let j = 0; j <= n / 2; j++) for (let i = -n / 2; i <= n / 2; i++) {
        if (Math.hypot(i, j) * px <= 0.3) continue;
        const overlap = (n - Math.abs(i)) * (n - j) / (n * n);
        peak = Math.max(peak, Math.sqrt(ac[(i + m) % m + j * m]!) / (norm * overlap));
      }
      console.log(span, a === slice ? 'density' : 'log density', 'side peak', peak);
      expect(peak).toBeLessThanOrEqual(0.2);
    }
  });

  test('3D shell spectra of density and log density below the deposit scale', () => {
    // Fit wavelengths 512..64 pc, above the pixel filter roll-off and
    // inside the 0.6 kpc top period.
    const n = 128, px = 1.024 / n;
    const cube = Float64Array.from({ length: n ** 3 }, (_, i) =>
      dustField(disc, tile, [6 + i % n * px, 0.7 + Math.floor(i / n) % n * px, Math.floor(i / n / n) * px], px));
    const freq = (i: number) => Math.min(i % n, n - i % n);
    const k = Array.from({ length: 15 }, (_, i) => i + 2);
    for (const [re, index] of [[cube.map(Math.log), 2.8], [cube, 2.5]] as const) {
      const im = new Float64Array(re.length), energy = new Float64Array(n);
      fft3(re, im, n, false);
      for (let i = 0; i < re.length; i++) {
        const shell = Math.round(Math.hypot(freq(i), freq(Math.floor(i / n)), freq(Math.floor(i / n / n))));
        energy[shell]! += re[i]! ** 2 + im[i]! ** 2;
      }
      // E(k) = 4 pi k^2 P(k).
      const slope = fitSlope(k, k.map(i => energy[i]!));
      console.log('3D E(k) slope', slope, 'per-mode slope', slope - 2);
      expect(Math.abs(slope - (2 - index))).toBeLessThan(0.3);
    }
  }, 120000);

  test('octave spacing, contrast and footprint culling', () => {
    expect(DUST_OCTAVES).toHaveLength(12);
    expect(disc.topPeriod).toBe(0.6);
    expect(DUST_OCTAVES.map(o => o.vertical)).toEqual([1, 1.5, 2, 2.25, 2.5, 2.75, 3, 3.2, 3.4, 3.6, 3.8, 4]);
    for (const [k, o] of DUST_OCTAVES.entries()) {
      expect(Math.abs(disc.ratio * o.ratioScale - 2)).toBeLessThan(0.07);
      if (k) expect(o.sigma / DUST_OCTAVES[k - 1]!.sigma).toBeCloseTo(1.07, 6);
    }
    for (const [px, budget] of [[0.16, 1], [0.04, 2], [0.02, 3], [0.01, 4], [0, 12]] as const) {
      let reads = 0;
      dustField(disc, () => { reads++; return [1, 1, 1, 1]; }, [1, 1, 0], px);
      expect(reads).toBe(budget);
    }
  });
});
