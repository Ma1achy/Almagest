// Real-GPU parity for the GAMER dust field: gamer_noise relies on
// u32 wrap-around, which the WGSL interpreter in the unit suite cannot run.
// Evaluates every band's gamer_sum and dust_field on the GPU at random points and
// footprints and compares with the CPU twin (physics/dust/gamer.ts).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { defaultDustFieldParams, dustField, dustFieldUniform } from '../src/photometric/physics/dust/field';
import { dustAnchor } from '../src/photometric/physics/dust/anchor';
import { GAMER_DEFAULTS, LUT_N, LUT_NA, gamerPhi, gamerSum } from '../src/photometric/physics/dust/gamer';

const here = path.dirname(fileURLToPath(import.meta.url));
const FIELD = fs.readFileSync(path.resolve(here, '../src/shaders/photometric/dust-field.wgsl'), 'utf8');
const LUT = fs.readFileSync(path.resolve(here, '../src/photometric/physics/data/gamer-lut.r16f'));

const HOST = `
@group(0) @binding(0) var<uniform> u_dust_field: DustFieldParams;
@group(0) @binding(1) var t_dust_tile: texture_3d<f32>;
@group(0) @binding(2) var s_dust_tile: sampler;
@group(0) @binding(3) var<storage, read> probe_in: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> probe_out: array<vec4f>;
fn dust_shear(r: f32, dr: f32) -> vec2f { return dust_log_spiral_shear(r); }
// Anchored at the galaxy centre: probe points are galaxy coordinates.
@group(0) @binding(5) var<storage, read> anchor: array<vec4f>;
fn dust_anchor(i: u32) -> vec4f { return anchor[i]; }
fn dust_tile(uvw: vec3f, lod: f32) -> vec4f { return textureSampleLevel(t_dust_tile, s_dust_tile, uvw, lod); }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= arrayLength(&probe_in)) { return; }
  let p = probe_in[i];
  let a = gamer_sum(p.xyz, p.w, 0u); let b = gamer_sum(p.xyz, p.w, 1u);
  let c = gamer_sum(p.xyz, p.w, 2u); let d = gamer_sum(p.xyz, p.w, 3u);
  probe_out[3u * i] = vec4f(a, b);
  probe_out[3u * i + 1u] = vec4f(c, d);
  probe_out[3u * i + 2u] = vec4f(dust_field(p.xyz, p.w), 0.0, 0.0, 0.0);
}`;

function lcg(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

test('GAMER dust field matches its CPU twin on the GPU', async ({ page }) => {
  const P = defaultDustFieldParams(4.737963903587083);
  const r = lcg(7);
  const n = 4096;
  const pts = new Float32Array(4 * n);
  for (let i = 0; i < n; i++) {
    // Galactic-scale positions; footprints span unresolved to every octave resolved.
    pts.set([(r() - 0.5) * 4, (r() - 0.5) * 4, (r() - 0.5) * 0.3, 10 ** (-6 + 5.5 * r())], 4 * i);
  }
  await page.goto('/');
  const out: number[] = await page.evaluate(async ({ code, uniform, anchor, pts, lut, n, nz }) => {
    const adapter = await navigator.gpu.requestAdapter();
    const device = await adapter!.requestDevice();
    const module = device.createShaderModule({ code });
    const info = await module.getCompilationInfo();
    const errors = info.messages.filter(m => m.type === 'error');
    if (errors.length) throw new Error(errors.map(m => `${m.lineNum}: ${m.message}`).join('\n'));
    const pipeline = device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: 'main' } });
    const buf = (data: Float32Array, usage: number) => {
      const b = device.createBuffer({ size: data.byteLength, usage: usage | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(b, 0, data as Float32Array<ArrayBuffer>);
      return b;
    };
    const ubuf = buf(new Float32Array(uniform), GPUBufferUsage.UNIFORM);
    const inp = buf(new Float32Array(pts), GPUBufferUsage.STORAGE);
    const rows = buf(new Float32Array(new Uint32Array(anchor).buffer), GPUBufferUsage.STORAGE);
    const outb = device.createBuffer({ size: 48 * n, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    const read = device.createBuffer({ size: 48 * n, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const tex = device.createTexture({ size: [n0(), n0(), nz], dimension: '3d', format: 'r16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    function n0() { return Math.round(Math.sqrt(lut.length / 2 / nz)); }
    device.queue.writeTexture({ texture: tex }, new Uint8Array(lut), { bytesPerRow: 2 * n0(), rowsPerImage: n0() }, [n0(), n0(), nz]);
    const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge', addressModeW: 'clamp-to-edge' });
    const bind = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [
      { binding: 0, resource: { buffer: ubuf } }, { binding: 1, resource: tex.createView() }, { binding: 2, resource: sampler },
      { binding: 3, resource: { buffer: inp } }, { binding: 4, resource: { buffer: outb } },
      { binding: 5, resource: { buffer: rows } },
    ] });
    const enc = device.createCommandEncoder();
    const pass = enc.beginComputePass();
    pass.setPipeline(pipeline); pass.setBindGroup(0, bind); pass.dispatchWorkgroups(Math.ceil(n / 64)); pass.end();
    enc.copyBufferToBuffer(outb, 0, read, 0, 48 * n);
    device.queue.submit([enc.finish()]);
    await read.mapAsync(GPUMapMode.READ);
    return Array.from(new Float32Array(read.getMappedRange()));
  }, { code: FIELD + HOST, uniform: Array.from(dustFieldUniform(P, GAMER_DEFAULTS)),
    anchor: Array.from(new Uint32Array(dustAnchor(dustFieldUniform(P, GAMER_DEFAULTS), null, [0, 0, 0]).buffer)), pts: Array.from(pts), lut: Array.from(LUT), n, nz: LUT_NA });

  expect(LUT.length).toBe(2 * LUT_N * LUT_N * LUT_NA);
  const dz: number[] = [], dsu: number[] = [], dphi: number[] = [];
  for (let i = 0; i < n; i++) {
    const w = [pts[4 * i]!, pts[4 * i + 1]!, pts[4 * i + 2]!] as const, fp = pts[4 * i + 3]!;
    const c = gamerSum(P, GAMER_DEFAULTS, w, fp);
    c.forEach((b, k) => {
      dz.push(Math.abs(out[12 * i + 2 * k]! - b.zr));
      dsu.push(Math.abs(out[12 * i + 2 * k + 1]! - b.su));
    });
    // LUT parity on the GPU's own band samples: the GPU reads the baked r16f
    // LUT, the CPU integrates exactly. (Comparing against the CPU's samples
    // would mix in f32 position rounding, ~0.03 lattice cells of the finest
    // octave at 9 kpc, amplified up to alpha / 2 floor = 10 near a ridge.)
    const gpuBands = [0, 1, 2, 3].map(k => ({ zr: out[12 * i + 2 * k]!, su: out[12 * i + 2 * k + 1]! }));
    dphi.push(Math.abs(Math.log(out[12 * i + 8]! / gamerPhi(gpuBands, GAMER_DEFAULTS))));
    void dustField;
  }
  const q = (a: number[], f: number) => [...a].sort((x, y) => x - y)[Math.floor(f * (a.length - 1))]!;
  console.log(`gamer parity |dz| med ${q(dz, .5).toExponential(2)} p99 ${q(dz, .99).toExponential(2)}; |dsu| p99 ${q(dsu, .99).toExponential(2)}; |dln phi| med ${q(dphi, .5).toExponential(2)} p99 ${q(dphi, .99).toExponential(2)}`);
  expect(q(dz, 0.5)).toBeLessThan(2e-3);
  expect(q(dz, 0.99)).toBeLessThan(3e-2);
  expect(q(dsu, 0.99)).toBeLessThan(1e-3);
  expect(q(dphi, 0.5)).toBeLessThan(5e-3);
  expect(q(dphi, 0.99)).toBeLessThan(4e-2);
});
