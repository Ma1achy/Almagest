/** Runs the engine's own layer of a young disc (birth/layer.ts) in a browser and hands back its linear light, for march.mjs: the grid is made on the page, of any size. */
import { defaultCamera, type CameraState } from '../../src/core/camera';
import { MILKY_WAY_KPC_PER_UNIT as K } from '../../src/photometric/milky-way';
import { bodyFrame, type Bands } from '../../src/photometric/body/frame';
import { CORE } from '../../src/photometric/body/birth/core';
import { BIRTH_JOBS, tell } from '../../src/photometric/body/birth/jobs';
import { BirthLayer, BirthRows } from '../../src/photometric/body/birth/layer';
import { BirthTables, PACKETS } from '../../src/photometric/body/birth/made';
import { CELLS, OWN_SHAPE, type BirthKind, type Cells } from '../../src/photometric/body/birth/record';
import { AU_M, birthScene, systemFrames, type DiscKind } from '../../src/photometric/body/scene';
import type { V3 } from '../../src/photometric/body/light';
import { flightFrames } from '../../src/photometric/scene/frames';
import { place } from '../../tests/body/poses';

export interface Ask { /** Of an eye that does not look at the star, au on the disc's axes, and its opening across, degrees. */ eye?: V3; look?: V3; fov?: number; kind: DiscKind; shape: Cells['shape']; octaves: number; by: Cells['by']; packets: number; um: number[]; far: number; above: number; az: number; width: number; w: number; h: number; /** Of the old program: here the layer goes on to its own number. */ passes: number }
const half = (h: number) => { const s = h & 0x8000 ? -1 : 1, e = h >> 10 & 31, m = h & 1023; return s * (e ? 2 ** (e - 15) * (1 + m / 1024) : m * 2 ** -24); };
async function draw(a: Ask) {
  await CORE.soon(); const gpu = (await navigator.gpu.requestAdapter())!, device = await gpu.requestDevice(), faults: string[] = []; device.addEventListener('uncapturederror', e => faults.push((e as GPUUncapturedErrorEvent).error.message));
  const cells = { shape: a.shape, octaves: a.octaves, by: a.by }; CELLS.whole = cells; CELLS.first = cells; for (const k in OWN_SHAPE) delete OWN_SHAPE[k as BirthKind]; Object.assign(PACKETS, { whole: a.packets, first: a.packets });
  const s = birthScene(a.kind), jobs = BIRTH_JOBS.jobs!, crew = () => ({ size: 1, know: (t: string, _: string, v: unknown) => tell(t, v), run: async (_: string, job: string, data: unknown) => { await new Promise(r => setTimeout(r)); return jobs[job]!.run(data); }, stop: () => {} });
  const i = a.above * Math.PI / 180, z = a.az * Math.PI / 180, d: V3 = [Math.sin(i) * Math.cos(z), Math.sin(i) * Math.sin(z), Math.cos(i)], up: V3 = [-Math.cos(i) * Math.cos(z), -Math.cos(i) * Math.sin(z), Math.sin(i)];
  // The disc's axes on the scene's: rows of `axes`.
  const X = s.spheres[0]!.birth!.axes, on = (v: V3) => [0, 1, 2].map(k => v[0] * X[k]! + v[1] * X[3 + k]! + v[2] * X[6 + k]!) as V3, tan = a.fov ? Math.tan(a.fov * Math.PI / 360) : a.width / 2 / a.far, fov = 2 * Math.atan(tan * a.h / a.w) * 180 / Math.PI, eye = a.eye ?? d.map(x => x * a.far) as V3, to = (a.look ?? [0, 0, 0]).map((x, k) => x - eye[k]!) as V3;
  const camera = Object.assign(defaultCamera(a.w, a.h), place(s, K, on(eye).map(x => x * AU_M) as V3, on(to), a.eye ? on([0, 0, 1]) : on(up), fov), { focalLength_mm: undefined }) as CameraState;
  const bands: Bands = { channels: a.um.map(u => [[u, 1]]), z: 0 }, f = bodyFrame(s, camera, flightFrames(K, systemFrames(s)), bands); let layer: BirthLayer; const heads: Float32Array[] = [];
  const room = { first: 1, fresh: false, put: (_: number, v: Float32Array<ArrayBuffer>) => { heads[0] = v; } };
  layer = new BirthLayer(device, () => {}, b => new BirthTables(device, b, () => {}, crew)); let n = 0; const t0 = performance.now(); let t1 = 0;
  for (let k = 0; k < 20000 && (n === 0 || layer.waits); k++) {
    // The engine's encoder goes on after what was recorded has been sent.
    let enc = device.createCommandEncoder(), drawn = false; const going = { beginComputePass: (d: GPUComputePassDescriptor) => enc.beginComputePass(d) } as GPUCommandEncoder;
    layer.write(f, bands, s, undefined, undefined, room); layer.encode(going, () => { drawn = true; device.queue.submit([enc.finish()]); enc = device.createCommandEncoder(); });
    if (drawn) { if (!t1) t1 = performance.now(); n++; await device.queue.onSubmittedWorkDone(); } else await new Promise(r => setTimeout(r, 20));
    if (faults.length) throw new Error(faults[0]);
  }
  const p = BirthRows.rows && heads[0]!, wide = p[BirthRows.float('used', 'width')]!, high = p[BirthRows.float('used', 'height')]!, seen = (layer.entries()[0]!.resource as GPUTextureView), stride = Math.ceil(wide * 16 / 256) * 256, back = device.createBuffer({ size: stride * high, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }), read = device.createBuffer({ size: stride * high + 256, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const module = device.createShaderModule({ code: `@group(0) @binding(0) var t: texture_2d<u32>; @group(0) @binding(1) var<storage, read_write> o: array<vec4u>; @compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) i: vec3u) { if (i.x < ${wide}u && i.y < ${high}u) { o[i.y * ${stride / 16}u + i.x] = textureLoad(t, vec2i(i.xy), 0); } }` }), pipe = device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: 'main' } });
  const enc = device.createCommandEncoder(), c = enc.beginComputePass(); c.setPipeline(pipe); c.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: seen }, { binding: 1, resource: { buffer: back } }] })); c.dispatchWorkgroups(Math.ceil(wide / 8), Math.ceil(high / 8)); c.end();
  enc.copyBufferToBuffer(back, 0, read, 0, stride * high); device.queue.submit([enc.finish()]); await read.mapAsync(GPUMapMode.READ); const v = new Uint32Array(read.getMappedRange()), out: number[] = [];
  // Light in the old unit: over the white of the bands.
  const { white } = await import('../../src/photometric/body/birth/layer'), W = a.kind === 'boiled' ? [1.66e15, 1.66e15, 1.66e15] : white(bands), u = [0, 1, 2].map(k => p[k]! / W[k]!);
  for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) { const o = (y * stride / 16 + x) * 4, h = [v[o]! & 65535, v[o]! >>> 16, v[o + 1]! & 65535, v[o + 1]! >>> 16, v[o + 2]! & 65535, v[o + 2]! >>> 16].map(half); out.push(h[0]! ** 2 * u[0]!, h[1]! ** 2 * u[1]!, h[2]! ** 2 * u[2]!, h[3]!, h[4]!, h[5]!); }
  return { wide, high, light: out, faults, made: (t1 - t0) / 1e3, drawn: (performance.now() - t1) / 1e3 };
}
(globalThis as unknown as { drawBirth: typeof draw }).drawBirth = draw;
