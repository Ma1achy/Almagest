// The march's dust noise at a moving camera origin, on the GPU, through the
// sampler's own field (dust_place, dust_octave), for the disc and for a named cloud's shear:
// against the double-precision field at the same galaxy points, and against
// itself from another origin. The yardstick is the former scheme at its
// best: the exact field at the galaxy point rounded to f32.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { defaultDustFieldParams, dustFieldUniform } from '../src/makers/galaxy/physics/dust/field';
import { GAMER_DEFAULTS, gamerSum } from '../src/makers/galaxy/physics/dust/gamer';
import { DUST_CLOUD_SHEAR } from '../src/makers/galaxy/physics/dust/anchor';
import { systemAnchor } from '../src/engine/volume/scene/origin';
import { VT_SYSTEM_ROWS, VtSysRow } from '../src/engine/volume/layout';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (f: string): string => fs.readFileSync(path.resolve(here, '../src', f), 'utf8')
  .replace(/^\/\/ #import \.\/(sample\/\w+\.wgsl)$/gm, (_, part: string) => read(`volume/${part}`)).replace(/^\/\/\s*#import.*$/gm, '');
const CODE = ['engine/volume/shaders/dust-field.wgsl', 'engine/volume/shaders/vt-traverse.wgsl', 'engine/volume/shaders/vt-neb.wgsl', 'engine/volume/shaders/dust-ir.wgsl', 'engine/volume/shaders/vt-sample.wgsl'].map(read).join('\n') + `
@group(0) @binding(0) var<storage, read> probe: array<vec4f>;   // xyz offset, w 1 for a named cloud
@group(0) @binding(1) var<storage, read_write> found: array<vec4f>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= arrayLength(&probe)) { return; }
  vt_sys_row = 0u;
  u_dust_field.scale = vt_tables[0]; u_dust_field.shape = vt_tables[1]; u_dust_field.phase = vt_tables[2]; u_dust_field.gamer = vt_tables[7];
  for (var k = 0u; k < 4u; k++) { u_dust_field.amp[k] = vt_tables[3u + k]; }
  if (probe[i].w > 0.) { u_dust_field.scale.z *= VT_CLOUD_SHEAR; dust_anchor_set = DUST_ANCHOR_SET; }
  for (var b = 0u; b < 4u; b++) { found[i][b] = gamer_sum(probe[i].xyz, 0., b).x; }
}`;

const KPC = 3.6, PC = 1 / (1000 * KPC);
type V3 = [number, number, number];

function lcg(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

test('dust noise is that of the galaxy point, wherever the origin is', async ({ page }) => {
  const params = { ...defaultDustFieldParams(KPC), vertical: 1 / Math.sqrt(.846), shear: 1.3 };
  const rows = new Float32Array(4 * VT_SYSTEM_ROWS);
  rows.set(dustFieldUniform(params), 0);
  const knots = Float32Array.from({ length: 16 }, (_, k) => 0.9 * Math.log(1 + 40 / (1 + k)));
  rows.set(knots, 4 * VtSysRow.shear);
  rows.set([1, 25 / KPC, KPC, 1], 4 * VtSysRow.misc);
  const maxR = Math.fround(25 / KPC);
  const shear = (r: number): readonly [number, number] => {
    const u = Math.min(15, 15 * Math.sqrt(r / maxR)), i = Math.min(14, Math.floor(u));
    return [knots[i]! + (knots[i + 1]! - knots[i]!) * (u - i), .5 * u * Math.abs(knots[i + 1]! - knots[i]!)];
  };
  // The uniform holds f32 parameters: the reference must use the same.
  const u = dustFieldUniform(params);
  const P = { ...params, topPeriod: u[0]!, ratio: u[1]!, shear: u[2]!, vertical: u[3]!, phase: [u[8]!, u[9]!, u[10]!] as V3 };
  const run = async (origin: V3, offsets: V3[], cloud: number) => {
    const table = rows.slice();
    const bits = new Uint32Array(table.buffer);
    bits.set(new Uint32Array(systemAnchor(rows, origin).buffer), 4 * VtSysRow.anchor);
    return page.evaluate(async ({ code, table, probe }) => {
      const device = await (await navigator.gpu.requestAdapter())!.requestDevice();
      const module = device.createShaderModule({ code });
      const errors = (await module.getCompilationInfo()).messages.filter(m => m.type === 'error');
      if (errors.length) throw new Error(errors.map(m => `${m.lineNum}: ${m.message}`).join('\n'));
      const pipeline = device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: 'main' } });
      const buf = (data: ArrayBufferView) => {
        const b = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
        device.queue.writeBuffer(b, 0, data as BufferSource);
        return b;
      };
      const n = probe.length / 4, size = 16 * n;
      const out = device.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
      const back = device.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
      const enc = device.createCommandEncoder(), pass = enc.beginComputePass();
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: buf(new Float32Array(probe)) } }, { binding: 1, resource: { buffer: out } }] }));
      pass.setBindGroup(1, device.createBindGroup({ layout: pipeline.getBindGroupLayout(1), entries: [
        { binding: 3, resource: { buffer: buf(new Uint32Array(table)) } }] }));
      pass.dispatchWorkgroups(Math.ceil(n / 64));
      pass.end();
      enc.copyBufferToBuffer(out, 0, back, 0, size);
      device.queue.submit([enc.finish()]);
      await back.mapAsync(GPUMapMode.READ);
      return Array.from(new Float32Array(back.getMappedRange()));
    }, { code: CODE, table: Array.from(bits), probe: offsets.flatMap(o => [...o, cloud]) });
  };
  await page.goto('/');
  const r = lcg(3), quantile = (a: number[], f: number) => [...a].sort((x, y) => x - y)[Math.floor(f * (a.length - 1))]!;
  const summary: Record<string, number[]> = {};
  // The last origin sits 0.01 pc inside a knot of the backtrace table.
  const ring = maxR * (9 / 15) ** 2;
  const places: [string, V3][] = [['8 kpc', [8 / KPC * .8, -8 / KPC * .6, .006]], ['30 kpc', [20 / KPC, 22.4 / KPC, .3]],
    ['table knot', [(ring - .01 * PC) * .6, (ring - .01 * PC) * .8, 0]]];
  for (const cloud of [0, 1]) for (const [place, origin] of places) {
    const name = place + (cloud ? ', cloud' : ''), Q = { ...P, shear: P.shear * (cloud ? DUST_CLOUD_SHEAR : 1) };
    const n = 4096, near: V3[] = [];
    for (let i = 0; i < n; i++) {
      const d = 10 ** (-3 + 4 * r()) * PC, z = 2 * r() - 1, a = 2 * Math.PI * r(), c = Math.sqrt(1 - z * z);
      near.push([d * c * Math.cos(a), d * c * Math.sin(a), d * z].map(Math.fround) as V3);
    }
    // The same points from an origin a few parsecs away. The offsets are rounded to f32 again: that is the limit held here.
    const step: V3 = [3.1 * PC, -2.3 * PC, .7 * PC], moved = origin.map((x, i) => x + step[i]!) as V3;
    const here = await run(origin, near, cloud);
    const there = await run(moved, near.map(p => p.map((x, i) => Math.fround(x - step[i]!)) as V3), cloud);
    const now: number[] = [], old: number[] = [], shift: number[] = [];
    near.forEach((p, i) => {
      const point = p.map((x, k) => x + origin[k]!) as V3;
      const ref = gamerSum(Q, GAMER_DEFAULTS, point, 0, shear);
      const rounded = gamerSum(Q, GAMER_DEFAULTS, point.map(Math.fround) as V3, 0, shear);
      for (let b = 0; b < 4; b++) {
        now.push(Math.abs(here[4 * i + b]! - ref[b]!.zr));
        old.push(Math.abs(rounded[b]!.zr - ref[b]!.zr));
        shift.push(Math.abs(here[4 * i + b]! - there[4 * i + b]!));
      }
    });
    summary[name] = [now, old, shift].flatMap(a => [quantile(a, .5), quantile(a, .99), quantile(a, 1)]);
    console.log(`${name}: |dz| med/p99/max new ${summary[name]!.slice(0, 3).map(x => x.toExponential(1)).join(' ')}; f32 galaxy coordinates ${summary[name]!.slice(3, 6).map(x => x.toExponential(1)).join(' ')}; between origins ${summary[name]!.slice(6).map(x => x.toExponential(1)).join(' ')}`);
  }
  for (const s of Object.values(summary)) {
    expect(s[2]).toBeLessThan(2e-3);
    // Two sets of f32 offsets of up to 14 pc, each good to 5e-7 pc.
    expect(s[8]).toBeLessThan(4e-3);
  }
  // Not vacuous: the former coordinate fails the same limit.
  expect(summary['8 kpc']![5]).toBeGreaterThan(2e-2);
});
