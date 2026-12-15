import { describe, expect, test } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import field from '../../src/shaders/photometric/dust-field.wgsl?raw';
import {
  DUST_OCTAVES, DUST_TILE, OCTAVE_ROTATIONS, bakeDustTile, defaultDustFieldParams, dustField, dustFieldUniform, tileSampler,
  type DustFieldParams, type TileSampler,
} from '../../src/photometric/physics/dust/field';
import { pdfStats, powerStats, type Map2 } from './ism-stats';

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
    // f32 texture coordinates reach ~10^3 tile periods: agree to f32 precision.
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

  // One bake shared by the statistical checks (about 3 s on the CPU).
  const levels = bakeDustTile();
  const tile = tileSampler(levels);

  test('the tile and every mip have unit-mean density channels', () => {
    for (const { n, data } of levels) {
      for (let c = 0; c < 3; c++) {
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

  test('log-density width and the column PDF and spectrum sit in the observed ranges', () => {
    // 3D: sigma_s^2 = ln(1 + b^2 M^2) gives 1.3-2.0 for M 5-15 at b 0.4 (Federrath+2008); the
    // defaults (fitted to the Planck columns) sit near M 6.
    const r = lcg(5);
    let s = 0, s2 = 0;
    const n = 20000;
    for (let i = 0; i < n; i++) {
      const l = Math.log(dustField(P, tile, [(r() - 0.5) * 4, (r() - 0.5) * 4, (r() - 0.5) * 0.1], 1e-6));
      s += l; s2 += l * l;
    }
    const sigma3 = Math.sqrt(s2 / n - (s / n) ** 2);
    expect(sigma3).toBeGreaterThan(1.2);
    expect(sigma3).toBeLessThan(2.3);

    // Columns through a slab 1 kpc deep (4 x the top period) of a 128 x 128 map 2 kpc wide.
    const kpc = 1 / 4.737963903587083, m = 128, steps = 48;
    const px = 2 * kpc / m;
    const data = new Float64Array(m * m);
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
      let col = 0;
      for (let k = 0; k < steps; k++) {
        const z = (k + 0.5) / steps * kpc;
        col += dustField(P, tile, [1.7 + i * px, 0.4 + z, (j - m / 2) * px], px);
      }
      data[i + m * j] = col / steps;
    }
    const map: Map2 = { data, nx: m, ny: m };
    const pdf = pdfStats(map);
    const pow = powerStats(map);
    console.log('dust_field: sigma_s 3D', sigma3.toFixed(3), 'column sigma_lnN', pdf.sigma_s.toFixed(3), 'tail', pdf.tail_alpha.toFixed(2), 'E(k) slope N', pow.slope_N.toFixed(2));
    // Planck Earth-view windows: sigma_lnN 0.40-0.84 (sky-earth.json); MHD_256 projections 0.41-0.45.
    expect(pdf.sigma_s).toBeGreaterThan(0.3);
    expect(pdf.sigma_s).toBeLessThan(0.9);
    // Shell spectrum E(k) = 2 pi k P(k): P(k) ~ k^-2.7..-2.9 (Miville-Deschenes+2010, 2016) gives -1.7..-1.9;
    // MHD_256 columns -2.6..-2.9, Planck windows -1.6..-2.5 (beam-limited).
    expect(pow.slope_N).toBeLessThan(-1.4);
    expect(pow.slope_N).toBeGreaterThan(-3.0);
  }, 120000);

  test('octave table is consistent', () => {
    for (const o of DUST_OCTAVES) {
      expect((o.lo as readonly number[]).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
      expect((o.hi as readonly number[]).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
      expect(o.w).toBeLessThanOrEqual(1);
    }
  });
});
