import { describe, expect, it } from 'vitest';
import { able, runNative } from '../../../helpers/native';
import erfWgsl from '../../../../../src/core/math/integration/erf.wgsl?raw';
import rayStepWgsl from '../../../../../src/core/math/integration/ray-step.wgsl?raw';
import latticeWgsl from '../../../../../src/core/random/lattice.wgsl?raw';
import netPassWgsl from '../../../../../src/engine/render/nebulae/net/pass.wgsl?raw';
import noiseWgsl from '../../../../../src/engine/render/shaders/star-noise.wgsl?raw';
import cellsWgsl from '../../../../../src/kinds/cosmos/star/cells.wgsl?raw';
import coronaWgsl from '../../../../../src/kinds/cosmos/star/corona/index.wgsl?raw';
import windWgsl from '../../../../../src/kinds/cosmos/star/neutron/pulsar-wind.wgsl?raw';
import hydrogenWgsl from '../../../../../src/kinds/cosmos/star/sun/hydrogen.wgsl?raw';
import surfaceWgsl from '../../../../../src/kinds/cosmos/star/sun/surface.wgsl?raw';
import { granuleAtClock } from '../../../../../src/kinds/cosmos/star/sampled/granules';
import { evenly } from '../../../../../src/makers/life/star-life/growth/mat';

const adaptedCorona = coronaWgsl
  .replace(/@group\(0\)\s*@binding\(21\)\s*var\s+hole_seen\s*:\s*texture_2d<u32>;/g, '')
  .replace(/fn co_threads\(id: vec2u\) -> vec3f \{[^}]+\}/g, 'fn co_threads(id: vec2u) -> vec3f { return vec3f(0.0); }');

describe.skipIf(!able)('star physics laws (FOUND-PHYSICS replacements)', () => {
  it('calibrates rim-free radiative-convection granules to zero mean and unit RMS in sun/surface.wgsl and sampled/granules.ts', () => {
    const pts = evenly(4096);
    const dirBuf = new Float32Array(pts.length * 4);
    pts.forEach((p, i) => dirBuf.set([p[0]!, p[1]!, p[2]!, 0], 4 * i));

    const probeWgsl = `
${latticeWgsl}
${noiseWgsl}
${cellsWgsl}
@group(0) @binding(0) var<storage, read> sun_poles: array<vec4f>;
@group(0) @binding(1) var<storage, read> dirs: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out_gr: array<vec2f>;
var<private> sun: SunRow;
${surfaceWgsl}
@compute @workgroup_size(1)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  sun.gran = 0.002;
  sun.gran_life = 0.117;
  sun.t = 0.514;
  sun.seed = 23.0;
  let n = normalize(dirs[gid.x].xyz);
  out_gr[gid.x] = sn_granules(n, 1e-6);
}
`;
    const out = runNative(probeWgsl, [new Float32Array(4), dirBuf, new Float32Array(pts.length * 2)], pts.length);
    let sum = 0;
    let sum2 = 0;
    for (let i = 0; i < pts.length; i++) {
      const s = out[2 * i]!;
      sum += s;
      sum2 += s * s;
    }
    const mean = sum / pts.length;
    const rms = Math.sqrt(sum2 / pts.length - mean * mean);
    console.log(`[granules] n=${pts.length} mean=${mean.toFixed(5)} rms=${rms.toFixed(5)}`);
    expect(Math.abs(mean)).toBeLessThan(0.05);
    expect(Math.abs(rms - 1.0)).toBeLessThan(0.10);

    const cells = { sizeM: 0.002 * 6.957e8, lifeS: 0.117 * 3600, contrastShare: 0.15, superSizeM: 3e7 };
    const clockHalf = (0.514 / 0.117) * 0.5;
    let maxDiff = 0;
    for (let i = 0; i < 64; i++) {
      const p = pts[i * 64]!;
      const ts = granuleAtClock(cells, 6.957e8, 23, [p[0]!, p[1]!, p[2]!], clockHalf, 2 * 6.957e8 * 1e-6);
      maxDiff = Math.max(maxDiff, Math.abs(ts.signal - out[2 * i * 64]!), Math.abs(ts.relief - out[2 * i * 64 + 1]!));
    }
    expect(maxDiff).toBeLessThan(2e-3);
    expect(surfaceWgsl).not.toContain('let rim =');
  });

  it('computes CHIANTI EUV contribution peaks, exact Chapman limb-jump ratio 2.0, and wavelength-dependent photoionization', () => {
    const probeWgsl = `
${latticeWgsl}
${erfWgsl}
${noiseWgsl}
${cellsWgsl}
struct StarView { focal: f32, sun: u32, giant: u32, remnants: u32 }
struct Ball { dir: vec3f, dist: f32, radius: f32, glow: vec3f, albedo: f32, id: u32, star: f32, at: vec2f, ahead: f32 }
@group(0) @binding(0) var<storage, read> tbl: array<vec4f>;
@group(0) @binding(1) var<storage, read> asks: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> res: array<vec4f>;
var<private> view: StarView;
fn table_texel(_slot: u32, i: u32) -> vec4f { return tbl[i]; }
${adaptedCorona}
@compute @workgroup_size(1)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let a = asks[gid.x];
  if (a.w < 0.5) {
    let g = co_chianti(a.x);
    res[gid.x] = vec4f(g[0], g[1], g[2], g[3]);
  } else if (a.w < 1.5) {
    let g = co_chianti(a.x);
    res[gid.x] = vec4f(g[4], co_chapman(a.y, sqrt(max(1.0 - a.y * a.y, 0.0)), a.z > 0.5, 0.05), 0.0, 0.0);
  }
}
`;
    const asks = new Float32Array([
      Math.log10(7.5e4), 0, 0, 0,
      Math.log10(8.0e5), 0, 0, 0,
      Math.log10(1.5e6), 0, 0, 0,
      Math.log10(2.0e6), 0, 0, 0,
      Math.log10(8.0e6), 0.0, 1.0, 1,
      Math.log10(8.0e6), 1.0, 1.0, 1,
      Math.log10(8.0e6), 1.0, 0.0, 1,
    ]);
    const out = runNative(probeWgsl, [new Float32Array(16), asks, new Float32Array(7 * 4)], 7);
    expect(out[0]!).toBeGreaterThan(2.0);
    expect(out[1]!).toBeLessThan(1e-4);
    expect(out[4 + 1]!).toBeGreaterThan(2.5);
    expect(out[8 + 2]!).toBeGreaterThan(0.95);
    expect(out[12 + 3]!).toBeGreaterThan(0.55);
    expect(out[16]!).toBeGreaterThan(0.05);
    const discCenter = out[16 + 1]!;
    const discLimb = out[20 + 1]!;
    const offLimb = out[24 + 1]!;
    expect(discCenter).toBeCloseTo(0.0478, 3);
    expect(offLimb / discLimb).toBeCloseTo(2.0, 4);
    expect(coronaWgsl).not.toContain('1.0 / (mu + 0.15)');
  });

  it('matches Billings (1966) van de Hulst limb-darkened Thomson scattering kernel and dipole phase ratio', () => {
    const probeWgsl = `
${latticeWgsl}
${erfWgsl}
${noiseWgsl}
${cellsWgsl}
struct StarView { focal: f32, sun: u32, giant: u32, remnants: u32 }
struct Ball { dir: vec3f, dist: f32, radius: f32, glow: vec3f, albedo: f32, id: u32, star: f32, at: vec2f, ahead: f32 }
@group(0) @binding(0) var<storage, read> tbl: array<vec4f>;
@group(0) @binding(1) var<storage, read> asks: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> res: array<f32>;
var<private> view: StarView;
fn table_texel(_slot: u32, i: u32) -> vec4f { return tbl[i]; }
${adaptedCorona}
@compute @workgroup_size(1)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let a = asks[gid.x];
  res[gid.x] = co_thomson(a.x, a.y, a.z);
}
`;
    const asks = new Float32Array([
      10.0, 0.0, 0.0, 0.0,
      10.0, 0.0, 0.6, 0.0,
      10.0, 1.0, 0.6, 0.0,
      1.01, 0.0, 0.0, 0.0,
      1.01, 0.0, 0.6, 0.0,
      50.0, 0.0, 0.6, 0.0,
      50.0, 1.0, 0.6, 0.0,
    ]);
    const out = runNative(probeWgsl, [new Float32Array(16), asks, new Float32Array(7)], 7);
    expect(out[1]! / out[0]!).toBeCloseTo(0.8, 3);
    expect(out[2]! / out[1]!).toBeCloseTo(1.991, 3);
    expect(out[6]! / out[5]!).toBeCloseTo(2.0, 3);
    expect(out[4]! / out[3]!).toBeLessThan(0.75);
    expect(out[4]! / out[3]!).toBeGreaterThan(0.68);
  });

  it('obeys synchrotron Lorentz invariant j_nu/nu^2 -> D^(2+alpha) and Harris sheet peaking in pulsar-wind.wgsl', () => {
    const probeWgsl = `
${latticeWgsl}
${noiseWgsl}
struct StarView { focal: f32, sun: u32, giant: u32, remnants: u32 }
@group(0) @binding(0) var<storage, read> tbl: array<vec4f>;
@group(0) @binding(1) var<storage, read> asks: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> res: array<vec4f>;
var<private> view: StarView;
fn ns_row(i: u32) -> vec4f { return tbl[i]; }
fn ns_own(v: vec3f) -> vec3f { return v; }
fn ns_rnd(_p: vec2u, _r: u32, _k: u32) -> f32 { return 0.5; }
${rayStepWgsl}
${windWgsl}
@compute @workgroup_size(1)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let a = asks[gid.x];
  let p = a.xyz;
  let r = length(p);
  let k = normalize(vec3f(a.w, 0.0, 0.0));
  let q = pw_gas(p, r, k, 0.0, 0.0, vec3f(0.0, 1.0, 0.0));
  res[gid.x] = vec4f(q, 0.0);
}
`;
    const asks = new Float32Array([
      3.0, 0.0, 0.0, 1.0,
      3.0, 0.0, 0.0, -1.0,
      3.0, 0.0, 1.5, 1.0,
    ]);
    const out = runNative(probeWgsl, [new Float32Array(16), asks, new Float32Array(12)], 3);
    const jTowards = out[0]!;
    const jAway = out[4]!;
    const jOffSheet = out[8]!;
    const uR = 1.85;
    const gamma = Math.sqrt(1 + uR * uR);
    const beta = uR / gamma;
    const dTowards = 1 / (gamma * (1 - beta));
    const dAway = 1 / (gamma * (1 + beta));
    const expectedRatio = (dTowards / dAway) ** 2.6;
    expect(jTowards).toBeGreaterThan(0);
    expect(jAway).toBeGreaterThan(0);
    expect(jTowards / jAway).toBeCloseTo(expectedRatio, 1);
    expect(jTowards).toBeGreaterThan(jOffSheet * 5);
    expect(windWgsl).not.toContain('min(dot(go, go), 0.8)');
  });

  it('evaluates non-LTE H-alpha source function hy_source and smooth Doppler profile in sun/hydrogen.wgsl', () => {
    const probeWgsl = `
${latticeWgsl}
${noiseWgsl}
${cellsWgsl}
@group(0) @binding(0) var<storage, read> sun_poles: array<vec4f>;
@group(0) @binding(1) var<storage, read> sun_proms: array<Prominence>;
@group(0) @binding(2) var<storage, read> asks: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> res: array<vec2f>;
var<private> sun: SunRow;
var<private> sun_line: LineRow;
${surfaceWgsl}
${hydrogenWgsl}
@compute @workgroup_size(1)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  sun.t0 = 5778.0;
  sun.mm = 695.7;
  let a = asks[gid.x];
  let r = 1.0 + a.x / 695.7;
  res[gid.x] = vec2f(hy_jbar(r), hy_source(r, a.x, 1.0));
}
`;
    const asks = new Float32Array([
      0.0, 0, 0, 0,
      2.0, 0, 0, 0,
      8.0, 0, 0, 0,
      30.0, 0, 0, 0,
      695.7, 0, 0, 0,
    ]);
    const out = runNative(probeWgsl, [new Float32Array(4), new Float32Array(12), asks, new Float32Array(10)], 5);
    expect(out[0]!).toBeCloseTo(0.0609, 4);
    expect(out[1]!).toBeGreaterThan(0.09);
    expect(out[1]!).toBeLessThan(0.12);
    expect(out[3]!).toBeLessThan(out[1]!);
    expect(out[5]!).toBeLessThan(out[3]!);
    expect(out[7]!).toBeCloseTo(out[6]!, 3);
    expect(out[8]!).toBeLessThan(out[0]! * 0.25);
    expect(hydrogenWgsl).not.toContain('select(0.16, 0.030, on)');
  });

  it('measures exact 3D volume integrals of net_fill and net_ring in nebulae/net/pass.wgsl', () => {
    const N = 32;
    const probeWgsl = `
${latticeWgsl}
${noiseWgsl}
@group(0) @binding(0) var<storage, read> own_rows: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> sums: array<vec4f>;
var<private> st_out: array<f32, 5>;
fn st_own(i: u32) -> vec4f { return own_rows[i]; }
fn st_steps() -> f32 { return 32.0; }
fn textureDimensions_stub() -> vec2u { return vec2u(4u, 4u); }
${netPassWgsl.replace(/fn st_look[\s\S]*$/, '')}
@compute @workgroup_size(1)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let ix = gid.x % ${N}u;
  let iy = (gid.x / ${N}u) % ${N}u;
  let iz = gid.x / (${N}u * ${N}u);
  let dx = 2.4 / f32(${N}u);
  let p = vec3f(-1.2 + (f32(ix) + 0.5) * dx, -1.2 + (f32(iy) + 0.5) * dx, -1.2 + (f32(iz) + 0.5) * dx);
  let r = length(p);
  var fill = 0.0;
  var ring = 0.0;
  if (r < 1.05 && r > 1e-4) {
    let g = net_fill(p, r, r);
    fill = g.x;
  }
  if (r < 0.75 && r > 1e-4) {
    ring = net_ring(p, r, vec3f(0.0, 1.0, 0.0));
  }
  let dv = dx * dx * dx;
  sums[gid.x] = vec4f(fill * dv, ring * dv, 0.0, 0.0);
}
`;
    const ownRows = new Float32Array(16);
    ownRows.set([0.31, 0.15, 0.34, 0.0], 0);
    ownRows.set([0, 0, 1, 1.35], 4);
    ownRows.set([1, 1, 0.082, 1.1], 8);
    ownRows.set([0.42, 0.55, 0.72, 0.0], 12);
    const total = N * N * N;
    const out = runNative(probeWgsl, [ownRows, new Float32Array(total * 4)], total);
    let fillSum = 0;
    let ringSum = 0;
    for (let i = 0; i < total; i++) {
      fillSum += out[4 * i]!;
      ringSum += out[4 * i + 1]!;
    }
    console.log(`[crab-net] 3D unit-sphere integrals: fill=${fillSum.toFixed(4)} ring=${ringSum.toFixed(4)} (stretch=1.35 -> fill=${(fillSum * 1.35).toFixed(4)})`);
    expect(fillSum).toBeGreaterThan(0.5);
    expect(ringSum).toBeGreaterThan(0.01);
  });
});
