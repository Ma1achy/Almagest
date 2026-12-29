// Real-GPU parity for the GAMER dust field: gamer_noise relies on
// u32 wrap-around, which the WGSL interpreter in the unit suite cannot run.
// Evaluates every band's gamer_sum and dust_field on the GPU at random points and
// footprints and compares with the CPU twin (physics/dust/gamer.ts).
//
// The two finest bands cannot agree closely: the origin is the galaxy's centre here, so positions are in 32 bits,
// and one f32 step at 9 kpc is about .06 of a period of the finest octave. So each
// band is held to three times what one such step does to the CPU twin at the same
// points. Positions relative to the camera should cure those bands; tighten the
// bound then.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { defaultDustFieldParams, dustFieldUniform } from '../src/photometric/physics/dust/field';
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
fn dust_mid(mid: f32) -> f32 { return mid; }
fn dust_rise() -> f32 { return 0.0; }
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

// Galactic-scale positions; footprints span unresolved to every octave resolved.
const P = defaultDustFieldParams(4.737963903587083), KPC = 4737.963903587083;
const N = 8192;
const pts = (() => {
  const r = lcg(7), a = new Float32Array(4 * N);
  for (let i = 0; i < N; i++) a.set([(r() - 0.5) * 4, (r() - 0.5) * 4, (r() - 0.5) * 0.3, 10 ** (-6 + 5.5 * r())], 4 * i);
  return a;
})();
const q = (a: number[], f: number) => a.length ? [...a].sort((x, y) => x - y)[Math.floor(f * (a.length - 1))]! : 0;

/** The probe's output for each version of the field's source. */
async function onGpu(page: Page, sources: string[]): Promise<number[][]> {
  await page.goto('/');
  return page.evaluate(async ({ codes, uniform, anchor, pts, lut, n, nz }) => {
    const adapter = await navigator.gpu.requestAdapter();
    const device = await adapter!.requestDevice();
    const buf = (data: Float32Array, usage: number) => {
      const b = device.createBuffer({ size: data.byteLength, usage: usage | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(b, 0, data as Float32Array<ArrayBuffer>);
      return b;
    };
    const ubuf = buf(new Float32Array(uniform), GPUBufferUsage.UNIFORM);
    const inp = buf(new Float32Array(pts), GPUBufferUsage.STORAGE), rows = buf(new Float32Array(new Uint32Array(anchor).buffer), GPUBufferUsage.STORAGE);
    const side = Math.round(Math.sqrt(lut.length / 2 / nz));
    const tex = device.createTexture({ size: [side, side, nz], dimension: '3d', format: 'r16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    device.queue.writeTexture({ texture: tex }, new Uint8Array(lut), { bytesPerRow: 2 * side, rowsPerImage: side }, [side, side, nz]);
    const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge', addressModeW: 'clamp-to-edge' });
    const results: number[][] = [];
    for (const code of codes) {
      const module = device.createShaderModule({ code });
      const errors = (await module.getCompilationInfo()).messages.filter(m => m.type === 'error');
      if (errors.length) throw new Error(errors.map(m => `${m.lineNum}: ${m.message}`).join('\n'));
      const pipeline = device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: 'main' } });
      const outb = device.createBuffer({ size: 48 * n, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
      const read = device.createBuffer({ size: 48 * n, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
      const bind = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: ubuf } }, { binding: 1, resource: tex.createView() }, { binding: 2, resource: sampler },
        { binding: 3, resource: { buffer: inp } }, { binding: 4, resource: { buffer: outb } }, { binding: 5, resource: { buffer: rows } },
      ] });
      const enc = device.createCommandEncoder();
      const pass = enc.beginComputePass();
      pass.setPipeline(pipeline); pass.setBindGroup(0, bind); pass.dispatchWorkgroups(Math.ceil(n / 64)); pass.end();
      enc.copyBufferToBuffer(outb, 0, read, 0, 48 * n);
      device.queue.submit([enc.finish()]);
      await read.mapAsync(GPUMapMode.READ);
      results.push(Array.from(new Float32Array(read.getMappedRange())));
    }
    return results;
  }, { codes: sources.map(f => f + HOST), uniform: Array.from(dustFieldUniform(P, GAMER_DEFAULTS)),
    anchor: Array.from(new Uint32Array(dustAnchor(dustFieldUniform(P, GAMER_DEFAULTS), null, [0, 0, 0]).buffer)), pts: Array.from(pts), lut: Array.from(LUT), n: N, nz: LUT_NA });
}

type Band = { zr: number; su: number };
const cpu = (() => {
  let made: { own: Band[]; near: Band[]; ln: number; lnNear: number }[] | undefined;
  return () => made ??= (() => {
    const r = lcg(11), step = (v: number) => v + 2 ** (Math.floor(Math.log2(Math.max(Math.abs(v), 1e-6))) - 23) * (r() < .5 ? -1 : 1);
    return Array.from({ length: N }, (_, i) => {
      const w = [pts[4 * i]!, pts[4 * i + 1]!, pts[4 * i + 2]!] as const, fp = pts[4 * i + 3]!;
      const own = gamerSum(P, GAMER_DEFAULTS, w, fp), near = gamerSum(P, GAMER_DEFAULTS, [step(w[0]), step(w[1]), step(w[2])], fp);
      return { own, near, ln: Math.log(gamerPhi(own, GAMER_DEFAULTS)), lnNear: Math.log(gamerPhi(near, GAMER_DEFAULTS)) };
    });
  })();
})();
const FINE = .05 / KPC;                       // .05 pc, scene units

/** Errors of one GPU run, and those over the bound. */
function judge(out: number[]) {
  const twin = cpu(), wrong: string[] = [], text: string[] = [];
  const gpu = (i: number): Band[] => [0, 1, 2, 3].map(k => ({ zr: out[12 * i + 2 * k]!, su: out[12 * i + 2 * k + 1]! }));
  const show = (a: number[]) => [.5, .9, .99].map(f => q(a, f).toExponential(1)).join(' ');
  for (const k of [0, 1, 2, 3]) {
    // Where the band is read at all.
    const at = twin.flatMap((t, i) => t.own[k]!.su < 1 - 1e-6 ? [i] : []);
    const e = at.map(i => Math.abs(gpu(i)[k]!.zr - twin[i]!.own[k]!.zr)), step = at.map(i => Math.abs(twin[i]!.near[k]!.zr - twin[i]!.own[k]!.zr));
    text.push(`band ${k} (${at.length} points) |dz| p50 p90 p99: gpu ${show(e)} | one f32 step ${show(step)}`);
    for (const f of [.5, .99]) if (q(e, f) > 3 * q(step, f)) wrong.push(`band ${k} p${100 * f}: ${q(e, f).toExponential(2)} over 3 x ${q(step, f).toExponential(2)}`);
  }
  const ln = twin.map((t, i) => Math.abs(Math.log(gamerPhi(gpu(i), GAMER_DEFAULTS)) - t.ln));
  for (const [lo, hi, name] of [[0, FINE, 'under .05 pc'], [FINE, 10 * FINE, '.05-.5 pc'], [10 * FINE, 100 * FINE, '.5-5 pc'], [100 * FINE, 9, 'over 5 pc']] as const) {
    const at = twin.flatMap((_, i) => pts[4 * i + 3]! >= lo && pts[4 * i + 3]! < hi ? [i] : []);
    text.push(`footprint ${name} (${at.length}) |dln density| p50 p90 p99: gpu ${show(at.map(i => ln[i]!))} | one f32 step ${show(at.map(i => Math.abs(twin[i]!.lnNear - twin[i]!.ln)))}`);
  }
  const wide = q(ln.filter((_, i) => pts[4 * i + 3]! > FINE), .99);
  if (wide > .05) wrong.push(`density p99 over .05 pc: ${wide.toFixed(3)}`);
  const su = q(twin.flatMap((t, i) => gpu(i).map((b, k) => Math.abs(b.su - t.own[k]!.su))), .99);
  if (su > 1e-3) wrong.push(`sigma p99 ${su.toExponential(2)}`);
  return { wrong, text };
}

test('GAMER dust field matches its CPU twin on the GPU', async ({ page }) => {
  const [out] = await onGpu(page, [FIELD]), { wrong, text } = judge(out!);
  console.log(text.join('\n'));
  expect(LUT.length).toBe(2 * LUT_N * LUT_N * LUT_NA);
  expect(wrong).toEqual([]);
  // LUT parity on the GPU's own band samples: the GPU reads the baked r16f
  // LUT, the CPU integrates exactly.
  const dphi = Array.from({ length: N }, (_, i) => Math.abs(Math.log(out![12 * i + 8]! /
    gamerPhi([0, 1, 2, 3].map(k => ({ zr: out![12 * i + 2 * k]!, su: out![12 * i + 2 * k + 1]! })), GAMER_DEFAULTS))));
  expect(q(dphi, 0.5)).toBeLessThan(5e-3);
  expect(q(dphi, 0.99)).toBeLessThan(4e-2);
});

test('the parity bound notices a formula that is slightly wrong', async ({ page }) => {
  const swap = (a: string, b: string) => { expect(FIELD).toContain(a); return FIELD.replace(a, b); };
  const phase = 'start.xyz + GAMER_ROT[k] * dp)';
  const broken: [string, string][] = [
    // A phase off by .05 of a period in one band alone.
    ...[0, 1, 2, 3].map(b => [`band ${b} phase`, swap(phase, `start.xyz + select(0.0, 0.05, k / 4u == ${b}u) + GAMER_ROT[k] * dp)`)] as [string, string]),
    ['shear angle 1 % off', swap('let h = 0.5 * sh.x;', 'let h = 0.505 * sh.x;')],
    ['filter 10 % wide', swap('let width = fp * (span', 'let width = fp * (1.1 * span')],
  ];
  const outs = await onGpu(page, broken.map(b => b[1]));
  const found = broken.map(([name], i) => [name, judge(outs[i]!).wrong] as const);
  found.forEach(([name, wrong]) => console.log(`${name}: ${wrong.join('; ') || 'NOT NOTICED'}`));
  found.forEach(([name, wrong]) => expect(wrong.length, name).toBeGreaterThan(0));
});
