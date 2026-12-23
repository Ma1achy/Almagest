/** The shader's own light_at and trace on a device, against the CPU's. Imported by a page served by vite (tools/body/check.mjs). */
import { bodyFrame, lightAtPoint } from '../../src/photometric/body/frame';
import { bodyTraceCode } from '../../src/photometric/body/pass';
import { twoSuns, type BodyScene } from '../../src/photometric/body/scene';
import type { V3 } from '../../src/photometric/body/light';
import { defaultCamera } from '../../src/rosse-core/camera';
import { MILKY_WAY_KPC_PER_UNIT } from '../../src/photometric/milky-way';
import { unpackLight } from '../../src/photometric/gpu/packed-light';
import { BodyPass } from '../../src/photometric/body/pass';
import { place, poses, sphere } from './poses';

/** Every sphere from everywhere, and closely where a source rises or a cover meets it. */
function points(scene: BodyScene, um: V3) {
  const cam = Object.assign(defaultCamera(1512, 945), poses(twoSuns(), MILKY_WAY_KPC_PER_UNIT).near);
  const f = bodyFrame(scene, cam, MILKY_WAY_KPC_PER_UNIT, { channels: um.map(x => [[x, 1]]), z: 0 }), at: { row: number; n: V3; k: number }[] = [];
  let state = 7;
  const random = () => (state = state * 48271 % 2147483647) / 2147483647;
  const unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
  f.order.forEach((body, row) => {
    if (body.albedo === undefined) return;
    f.sourceRow.forEach((star, k) => {
      const P = (j: number) => [0, 1, 2].map(i => f.pairs[(row * f.order.length + j) * 4 + i]!) as V3, s = unit(P(star));
      const e = unit(Math.abs(s[2]) < 0.9 ? [s[1], -s[0], 0] : [0, s[2], -s[1]]), g: V3 = [s[1] * e[2] - s[2] * e[1], s[2] * e[0] - s[0] * e[2], s[0] * e[1] - s[1] * e[0]];
      for (let i = 0; i < 3000; i++) {
        const a = random() * 7, near = i % 3 === 0 ? 1.57 + (random() - .5) * .03 : i % 3 === 1 ? Math.acos(2 * random() - 1) : random() * .9;
        at.push({ row, k, n: unit([0, 1, 2].map(j => s[j]! * Math.cos(near) + Math.sin(near) * (e[j]! * Math.cos(a) + g[j]! * Math.sin(a))) as V3) });
      }
    });
  });
  return { f, at };
}

export async function compareLight(um: V3 = [0.63, 0.53, 0.45]) {
  const adapter = (await navigator.gpu.requestAdapter())!, device = await adapter.requestDevice();
  const errors: string[] = [];
  device.addEventListener('uncapturederror', e => errors.push((e as GPUUncapturedErrorEvent).error.message));
  const { f, at } = points(twoSuns(), um);
  const code = bodyTraceCode() + `
struct Ask { normal: vec3f, word: u32 }
@group(1) @binding(0) var<storage, read> ask: array<Ask>;
@group(1) @binding(1) var<storage, read_write> found: array<vec4f>;
@compute @workgroup_size(64) fn probe(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&ask)) { return; }
  let a = ask[id.x];
  let l = light_at(BodyPoint(a.word >> 8u, a.normal), a.word & 255u);
  found[2u * id.x] = vec4f(l.light, l.width);
  found[2u * id.x + 1u] = vec4f(l.dir, l.share.y);
}`;
  const module = device.createShaderModule({ code }), S = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;
  const messages = (await module.getCompilationInfo()).messages.filter(m => m.type === 'error').map(m => m.message);
  if (messages.length) throw Error(messages.join('\n'));
  const pipe = device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: 'probe' } });
  // The picture's own entry must compile too.
  device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: 'body_trace' } });
  const make = (d: Float32Array | Uint32Array) => {
    const b = device.createBuffer({ size: d.byteLength, usage: S });
    device.queue.writeBuffer(b, 0, d.buffer as ArrayBuffer);
    return b;
  };
  const ask = new Float32Array(at.length * 4), word = new Uint32Array(ask.buffer);
  at.forEach((p, i) => { ask.set(p.n, 4 * i); word[4 * i + 3] = p.row << 8 | p.k; });
  const size = at.length * 32, found = device.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const back = device.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const enc = device.createCommandEncoder(), pass = enc.beginComputePass();
  pass.setPipeline(pipe);
  pass.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0),
    entries: [f.balls, f.sources, f.pairs, f.cover].map((d, i) => ({ d, i })).filter(x => x.i > 0).map(({ d, i }) => ({ binding: 1 + i, resource: { buffer: make(d) } })) }));
  pass.setBindGroup(1, device.createBindGroup({ layout: pipe.getBindGroupLayout(1), entries: [make(ask), found].map((buffer, binding) => ({ binding, resource: { buffer } })) }));
  pass.dispatchWorkgroups(Math.ceil(at.length / 64));
  pass.end();
  enc.copyBufferToBuffer(found, 0, back, 0, size);
  device.queue.submit([enc.finish()]);
  await back.mapAsync(GPUMapMode.READ);
  const got = new Float32Array(back.getMappedRange());
  let light = 0, turn = 0, partial = 0, lit = 0, nightLight = 0, own = 0;
  at.forEach((p, i) => {
    // The shader is given the normal in single precision.
    const n = [ask[4 * i]!, ask[4 * i + 1]!, ask[4 * i + 2]!] as V3, want = lightAtPoint(f, p.row, n, p.k);
    const full = f.sources[p.k * 8 + 1]! * (149597870.7 / Math.hypot(...[0, 1, 2].map(j => f.pairs[(p.row * f.order.length + f.sourceRow[p.k]!) * 4 + j]!))) ** 2;
    const err = Math.abs(got[8 * i + 1]! - want.light[1]) / full;
    if (err > light) { light = err; own = want.share[1]; }
    if (want.share[1] > 0) lit++; else nightLight = Math.max(nightLight, got[8 * i + 1]! / full);
    if (want.share[1] > 0 && want.share[1] < 1) partial++;
    if (want.share[1] > 0.001) turn = Math.max(turn, Math.hypot(...[0, 1, 2].map(j => got[8 * i + 4 + j]! - want.dir[j]!)) / want.width);
  });
  const info = adapter.info;
  device.destroy();
  return { adapter: `${info.vendor} ${info.architecture} ${info.description}`, points: at.length, lit, partial,
    lightError: light, atShare: own, nightLight, directionErrorInRadii: turn, errors };
}

/** The thin lit rim of the moon, `phase` degrees from new: every pixel against the mean of the same picture 8 times as fine. */
export async function compareRim(phases = [150, 170, 176], radiusPx = 40) {
  const device = await (await navigator.gpu.requestAdapter())!.requestDevice(), errors: string[] = [], rows = [];
  device.addEventListener('uncapturederror', e => errors.push((e as GPUUncapturedErrorEvent).error.message));
  const scene = twoSuns(), k = MILKY_WAY_KPC_PER_UNIT, moon = sphere(scene, 'moon'), sun = sphere(scene, 'sun a');
  const to = sun.position.map((x, i) => x - moon.position[i]!) as V3, l = Math.hypot(...to), far = 40 * moon.radiusM, n = 128;
  const e = to.map(x => x / l) as V3, h = Math.hypot(e[0], e[1]), side: V3 = [-e[1] / h, e[0] / h, 0];
  const draw = async (phase: number, fine: number) => {
    const a = phase * Math.PI / 180, dir = e.map((x, i) => x * Math.cos(a) + side[i]! * Math.sin(a)) as V3, size = n * fine;
    const eye = dir.map((x, i) => moon.position[i]! + x * far) as V3;
    const cam = Object.assign(defaultCamera(size, size), place(scene, k, eye, dir.map(x => -x) as V3, [0, 0, 1], 2 * Math.atan(n / 2 / radiusPx / 40) * 180 / Math.PI));
    const pass = new BodyPass(device);
    pass.scene = scene;
    pass.size(size, size);
    pass.write(cam, k, 1, 1, { channels: [0.63, 0.53, 0.45].map(x => [[x, 1]]), z: 0 });
    // Copies need a usage the planes of the renderer do not ask for: read them through a shader.
    const read = device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code: `
@group(0) @binding(0) var t: texture_2d<u32>;
@group(0) @binding(1) var<storage, read_write> o: array<u32>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) { o[id.y * ${size}u + id.x] = textureLoad(t, id.xy, 0).x; }` }), entryPoint: 'main' } });
    const words = device.createBuffer({ size: size * size * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    const back = device.createBuffer({ size: words.size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), enc = device.createCommandEncoder();
    pass.encode(enc);
    const p = enc.beginComputePass();
    p.setPipeline(read);
    p.setBindGroup(0, device.createBindGroup({ layout: read.getBindGroupLayout(0), entries: [{ binding: 0, resource: pass.light.createView() }, { binding: 1, resource: { buffer: words } }] }));
    p.dispatchWorkgroups(size / 8, size / 8);
    p.end();
    enc.copyBufferToBuffer(words, 0, back, 0, words.size);
    device.queue.submit([enc.finish()]);
    await back.mapAsync(GPUMapMode.READ);
    const rgb = unpackLight(new Uint32Array(back.getMappedRange())), out = new Float64Array(n * n), step = rgb.length / (size * size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) out[Math.floor(y / fine) * n + Math.floor(x / fine)]! += rgb[(y * size + x) * step + 1]! / fine ** 2;
    pass.destroy(); words.destroy(); back.destroy();
    return out;
  };
  for (const phase of phases) {
    const got = await draw(phase, 1), want = await draw(phase, 8), top = Math.max(...want);
    let worst = 0, lost = 0, thin = 0;
    want.forEach((w, i) => { worst = Math.max(worst, Math.abs(got[i]! - w) / top); if (w > .02 * top) { thin++; if (got[i]! < .25 * w) lost++; } });
    rows.push({ phase, widestPx: radiusPx * (1 + Math.cos(phase * Math.PI / 180)), total: got.reduce((a, b) => a + b, 0) / want.reduce((a, b) => a + b, 0),
      worstPixelOfTop: worst, pixels: thin, lost });
  }
  device.destroy();
  return { rows, errors };
}
