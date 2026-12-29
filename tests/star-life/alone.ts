/** Star life drawn by the engine's own body pass and nothing else (no galaxy, film or filter), on the processor: numbers to hold against the old pictures. Imported by a page served by vite (tools/star-life/alone.mjs). */
import { defaultCamera, mat3ToQuat, type CameraState } from '../../src/core/camera';
import { workerCrew } from '../../src/engine/crew';
import { Jobs } from '../../src/engine/jobs';
import { BodyPass } from '../../src/photometric/body/pass';
import { radiance } from '../../src/photometric/body/planck';
import { systemFrames, type BodyScene } from '../../src/photometric/body/scene';
import { unpackLight } from '../../src/photometric/gpu/packed-light';
import { MILKY_WAY_KPC_PER_UNIT } from '../../src/photometric/milky-way';
import { flightFrames } from '../../src/photometric/scene/frames';
import { cameraAt, frameOf, sceneOf, smallScene, viewOf } from '../../src/small/scenes';
import { STAR_LIFE_PLACES } from '../../src/star-life/places';
import { facing } from '../../src/ui/travel';

/** `paths`: light paths a point in a room of cells, or pictures drawn, before it is read. */
export interface View { scene: string; width?: number; height?: number; paths?: number; um?: [number, number, number]; seconds?: number }
let device: GPUDevice | null = null; const errors: string[] = [];
/** Light over that of the star's mean disc, three numbers a pixel, top row first, as text. */
export async function draw(v: View): Promise<{ b64: string; info: object }> {
  const t0 = performance.now(), w = v.width ?? 320, h = v.height ?? 200, S = sceneOf(v.scene), scene: BodyScene = S ? smallScene(S) : STAR_LIFE_PLACES.find(p => p.id === v.scene)!.make(), frames = flightFrames(MILKY_WAY_KPC_PER_UNIT, systemFrames(scene)), look = scene.look;
  const camera: CameraState = Object.assign(defaultCamera(w, h), { width: w, height: h, fovYDeg: S?.fov ?? look!.fov, focalLength_mm: undefined });
  if (S) Object.assign(camera, cameraAt(viewOf(S, w, h), frameOf(scene, frames, scene.small![0]!), frames));
  else { const at = { frame: scene.frame, cell: [0, 0, 0] as [number, number, number], offset: look!.eye }; const s = scene.frame.unitPc / frames.scene.unitPc, flyPos = scene.frame.offset.map((x, i) => x + look!.eye[i]! * s) as [number, number, number]; Object.assign(camera, { mode: 'fly', flyPos, place: { at, flyPos: [...flyPos] }, flyQuat: mat3ToQuat(facing(look!.fwd, look!.up).flat()) }); }
  if (!device) { const a = (await navigator.gpu.requestAdapter())!; device = await a.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: a.limits.maxStorageBufferBindingSize, maxBufferSize: a.limits.maxBufferSize } }); device.addEventListener('uncapturederror', e => errors.push((e as GPUUncapturedErrorEvent).error.message.slice(0, 900))); }
  const dev = device, P = new BodyPass(dev), jobs = new Jobs(workerCrew(() => new Worker(new URL('../../src/kinds/worker.ts', import.meta.url), { type: 'module' }))); P.jobs = () => jobs;
  await P.compile(); await P.prepare(scene); P.scene = scene; P.size(w, h);
  const um = v.um ?? [0.61, 0.55, 0.465], bands = { channels: um.map(x => [[x, 1] as [number, number]]), z: 0 }; let n = 0; const times: number[] = [];
  for (const until = performance.now() + 1e3 * (v.seconds ?? 200); performance.now() < until; n++) {
    P.write(camera, frames, 1e9, 1, bands, 0.05); const t = performance.now(), e = [dev.createCommandEncoder()];
    P.encode(e[0]!); dev.queue.submit([e[0]!.finish()]); await dev.queue.onSubmittedWorkDone(); times.push(performance.now() - t);
    if (n > 2 && !P.partsWaited || v.paths && n >= v.paths) break; await new Promise(r => setTimeout(r, 0));
  }
  const read = dev.createComputePipeline({ layout: 'auto', compute: { entryPoint: 'm', module: dev.createShaderModule({ code: `@group(0) @binding(0) var a: texture_2d<u32>; @group(0) @binding(1) var<storage, read_write> o: array<u32>;
    @compute @workgroup_size(8, 8) fn m(@builtin(global_invocation_id) i: vec3u) { let s = textureDimensions(a); if (any(i.xy >= s)) { return; } o[i.y * s.x + i.x] = textureLoad(a, i.xy, 0).x; }` }) } });
  const out = dev.createBuffer({ size: w * h * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }), back = dev.createBuffer({ size: w * h * 4, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), q = dev.createCommandEncoder(), p = q.beginComputePass();
  p.setPipeline(read); p.setBindGroup(0, dev.createBindGroup({ layout: read.getBindGroupLayout(0), entries: [{ binding: 0, resource: P.light.createView() }, { binding: 1, resource: { buffer: out } }] })); p.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8)); p.end(); q.copyBufferToBuffer(out, 0, back, 0, w * h * 4); dev.queue.submit([q.finish()]);
  await back.mapAsync(GPUMapMode.READ); const light = unpackLight(new Uint32Array(back.getMappedRange().slice(0))), star = scene.spheres[0]!, mean = um.map(x => radiance(star.temperatureK, x) * (Math.PI / 648000) ** 2), focal = h / 2 / Math.tan(camera.fovYDeg! * Math.PI / 360), data = new Float32Array(3 * w * h);
  for (let i = 0; i < w * h; i++) { const wide = (1 + (((i % w) + .5 - w / 2) ** 2 + (Math.floor(i / w) + .5 - h / 2) ** 2) / focal ** 2) ** 1.5; for (let c = 0; c < 3; c++) data[3 * i + c] = light[4 * i + c]! / mean[c]! * wide; }
  const b = new Uint8Array(data.buffer); let t = ''; for (let i = 0; i < b.length; i += 8192) t += String.fromCharCode(...b.subarray(i, i + 8192));
  times.sort((x, y) => x - y); const info = { w, h, pictures: n + 1, parts: P.parts, waits: P.partsWaited, seconds: Math.round((performance.now() - t0) / 100) / 10, middle: times[times.length >> 1], errors: errors.splice(0) }; P.scene = null; jobs.stop();
  return { b64: btoa(t), info };
}
