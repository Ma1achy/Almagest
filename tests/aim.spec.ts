// A telescope locked on a far target (docs/endless-zoom.md): the march's own ray set-up (m_aim) and dust noise, on the GPU,
// against the double-precision field at the point each pixel should see. 8 kpc away, pictures from 1 pc to 0.02 pc wide.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { defaultDustFieldParams, dustFieldUniform } from '../src/makers/galaxy/physics/dust/field';
import { GAMER_DEFAULTS, gamerSum } from '../src/makers/galaxy/physics/dust/gamer';
import { systemAnchor } from '../src/engine/volume/origin';
import { VT_SYSTEM_ROWS, VtSysRow } from '../src/engine/volume/layout';
import { writeObsCamera } from '../src/engine/volume/closure';
import { aimCamera, cameraFocalPx, cameraFrame, cameraRotationMatrix, defaultCamera, type CameraState } from '../src/core/camera';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (f: string): string => fs.readFileSync(path.resolve(here, '../src', f), 'utf8')
  .replace(/^\/\/ #import \.\/((sample|march)\/\w+\.wgsl)$/gm, (_, part: string, of: string) => read(of === 'march' ? part : `volume/${part}`)).replace(/^\/\/\s*#import.*$/gm, '');
const cut = (s: string, from: string) => { const a = s.indexOf(from), b = s.indexOf('\n}\n', a); if (a < 0 || b < 0) throw new Error(`no ${from}`); return s.slice(a, b + 3); };
const march = read('engine/volume/shaders/dust-volume-march.wgsl');
const CODE = ['engine/volume/shaders/dust-field.wgsl', 'engine/volume/shaders/vt-traverse.wgsl', 'engine/volume/shaders/vt-neb.wgsl', 'engine/volume/shaders/dust-ir.wgsl', 'engine/volume/shaders/vt-sample.wgsl'].map(read).join('\n') + `
${cut(read('engine/points/shaders/splat-types.wgsl'), 'struct ObsUniform {')}${cut(march, 'struct DvAcc {')}
@group(0) @binding(0) var<uniform> obs: ObsUniform;
@group(0) @binding(1) var<storage, read> probe: array<vec4f>;   // pixel, depth behind the target
@group(0) @binding(2) var<storage, read_write> found: array<vec4f>;
@group(0) @binding(3) var<uniform> u_acc: DvAcc;
var<private> m_jit: f32; var<private> m_dlen: f32; var<private> m_dir: vec3f; var<private> m_eye: vec3f; var<private> m_k: u32; var<private> m_threshold: f32;
var<private> m_tau: f32; var<private> m_trans: vec3f; var<private> m_lvl: i32; var<private> m_emis: vec3f; var<private> m_start: f32; var<private> m_finish: f32; var<private> m_tail_m: f32; var<private> m_tail_c: f32;
fn dv_cross_level(k: u32) -> f32 { return 0.0; }
fn l_zero() -> vec3f { return vec3f(0.0); }
fn l_attn(k: vec3f, x: f32, cap: f32) -> vec3f { return exp(-min(k * x, vec3f(cap))); }
${cut(march, 'struct PixelRay {')}${cut(march, 'fn pixel_ray(')}${cut(march, 'fn m_aim(')}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= arrayLength(&probe)) { return; }
  vt_sys_row = 0u;
  m_aim(probe[i].xy, 0.5);
  let q = dust_frame_at(m_eye + m_dir * probe[i].z, vt_tables[0]);
  var sum = vec4f(0.);
  for (var k = 0u; k < 16u; k++) { sum[k / 4u] += vt_tables[3u + k / 4u][k % 4u] * dust_octave(k, q.xyz * dust_anchor(DUST_ANCHOR_FREQ + k / 4u)[k % 4u]); }
  found[i] = sum;
}`;
type V3 = [number, number, number];
const KPC = 3.6, PC = 1 / (1000 * KPC), W = 1024;

test('a pixel sees its own dust, however far away and narrow the view', async ({ page }) => {
  const params = { ...defaultDustFieldParams(KPC), vertical: 1 / Math.sqrt(.846), shear: 1.3 }, rows = new Float32Array(4 * VT_SYSTEM_ROWS), knots = Float32Array.from({ length: 16 }, (_, k) => 0.9 * Math.log(1 + 40 / (1 + k)));
  rows.set(dustFieldUniform(params), 0); rows.set(knots, 4 * VtSysRow.shear); rows.set([1, 25 / KPC, KPC, 1], 4 * VtSysRow.misc);
  const maxR = Math.fround(25 / KPC), u = dustFieldUniform(params), P = { ...params, topPeriod: u[0]!, ratio: u[1]!, shear: u[2]!, vertical: u[3]!, phase: [u[8]!, u[9]!, u[10]!] as V3 };
  const shear = (r: number): readonly [number, number] => { const x = Math.min(15, 15 * Math.sqrt(r / maxR)), i = Math.min(14, Math.floor(x)); return [knots[i]! + (knots[i + 1]! - knots[i]!) * (x - i), .5 * x * Math.abs(knots[i + 1]! - knots[i]!)]; };
  const sun: V3 = [8.1 / KPC, .3 / KPC, .005], target: V3 = [2.2 / KPC, 5.7 / KPC, .01], D = Math.hypot(...target.map((x, i) => x - sun[i]!)), n = 2048;
  await page.goto('/');
  const worst: Record<string, number[]> = { aimed: [], camera: [] };
  for (const wide of [1, .1, .02]) for (const how of ['aimed', 'camera'] as const) {
    const c: CameraState = { ...defaultCamera(W, W), mode: 'fly', flyPos: [...sun] as V3, fovYDeg: 2 * Math.atan(wide * PC / D / 2) * 180 / Math.PI }; aimCamera(c, target); if (how === 'camera') delete c.aim;
    const { origin, shift } = cameraFrame(c), r = cameraRotationMatrix(c), focal = cameraFocalPx(c), obs = new Float32Array(76); writeObsCamera(obs, c);
    const table = rows.slice(); new Uint32Array(table.buffer).set(new Uint32Array(systemAnchor(rows, origin).buffer), 4 * VtSysRow.anchor);
    const probe: number[] = [], truth: V3[] = [];
    for (let i = 0; i < n; i++) {
      const x = W * ((i * .7548776662) % 1), y = W * ((i * .5698402910) % 1), s = wide * PC * (((i * .6180339887) % 1) - .5), t = Math.fround(D - shift + s); probe.push(x, y, t, 0);
      const px = Math.fround(x), py = Math.fround(y), a = [(px - W / 2) / focal, (py - W / 2) / focal], z = D + s;
      truth.push([0, 1, 2].map(k => target[k]! + (a[0]! * r[k]! + a[1]! * r[3 + k]!) * z - s * r[6 + k]!) as V3);
    }
    const got = await page.evaluate(async ({ code, table, probe, obs }) => {
      const device = await (await navigator.gpu.requestAdapter())!.requestDevice(), module = device.createShaderModule({ code }), errors = (await module.getCompilationInfo()).messages.filter(m => m.type === 'error');
      if (errors.length) throw new Error(errors.map(m => `${m.lineNum}: ${m.message}`).join('\n'));
      const pipeline = device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: 'main' } }), buf = (data: ArrayBufferView, usage: number) => { const b = device.createBuffer({ size: data.byteLength, usage: usage | GPUBufferUsage.COPY_DST }); device.queue.writeBuffer(b, 0, data as BufferSource); return b; };
      const size = 4 * probe.length, out = device.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }), back = device.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }), enc = device.createCommandEncoder(), pass = enc.beginComputePass(), ST = GPUBufferUsage.STORAGE, UN = GPUBufferUsage.UNIFORM;
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [buf(new Float32Array(obs), UN), buf(new Float32Array(probe), ST), out, buf(new Float32Array(12), UN)].map((buffer, binding) => ({ binding, resource: { buffer } })) }));
      pass.setBindGroup(1, device.createBindGroup({ layout: pipeline.getBindGroupLayout(1), entries: [{ binding: 3, resource: { buffer: buf(new Uint32Array(table), ST) } }] }));
      pass.dispatchWorkgroups(Math.ceil(probe.length / 256)); pass.end(); enc.copyBufferToBuffer(out, 0, back, 0, size); device.queue.submit([enc.finish()]); await back.mapAsync(GPUMapMode.READ);
      return Array.from(new Float32Array(back.getMappedRange()));
    }, { code: CODE, table: Array.from(new Uint32Array(table.buffer)), probe, obs: Array.from(obs) });
    // The finest band: grains of 0.01 to 0.08 pc.
    const err = truth.map((p, i) => Math.abs(got[4 * i + 3]! - gamerSum(P, GAMER_DEFAULTS, p, 0, shear)[3]!.zr)).sort((a, b) => a - b); worst[how]!.push(err[n - 1]!);
    console.log(`${wide} pc wide at 8 kpc, ${how}: |dz| median ${err[n >> 1]!.toExponential(1)} max ${err[n - 1]!.toExponential(1)}`);
  }
  for (const e of worst.aimed!) expect(e).toBeLessThan(5e-3);
  // Not vacuous: the camera's own origin fails.
  expect(Math.max(...worst.camera!)).toBeGreaterThan(2e-2);
});
