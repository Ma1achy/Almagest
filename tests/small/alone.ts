/** The small world drawn by the engine's own body pass and nothing else (no galaxy, telescope or film): quick looks, and numbers to hold against the old pictures. Imported by a page served by vite (tools/small/alone.mjs). */
import { cameraFocalPx, defaultCamera, type CameraState } from '../../src/core/camera';
import { workerCrew } from '../../src/engine/crew';
import { Jobs } from '../../src/engine/jobs';
import { BodyPass } from '../../src/engine/body/pass';
import { makePage } from '../../src/kinds/planet/land/page';
import { world, type World } from '../../src/kinds/planet/land/relief';
import { globeOf } from '../../src/kinds/planet/living/relief';
import { SmallLayer } from '../../src/engine/body/small';
import { radiance } from '../../src/core/planck';
import { systemFrames } from '../../src/engine/body/scene';
import { unpackLight } from '../../src/engine/gpu/packed-light';
import { MILKY_WAY_KPC_PER_UNIT } from '../../src/makers/galaxy/milky-way';
import { flightFrames } from '../../src/universe/scene-frames';
import { LADDERS } from '../../src/kinds/small/ladder';
import { cameraAt, halfOf } from '../../src/kinds/small/scene-view';
import { sceneOf } from '../../src/kinds/small/scene-list';
import { smallScene } from '../../src/session/small-world';
import { frameOf } from '../../src/kinds/small/scene-frame';
import { poseAt } from '../../src/kinds/small/way';

/** `field`: m across; `off`: the middle moved aside, in widths; `keys`: as in flight, without the page a view at rest gets; `living`: with its world, not a plain ball; `paths`: light paths a pixel inside a cell, all of them when left out. */
export interface View { scene: string; field?: number; fov?: number; off?: [number, number]; keys?: boolean; living?: boolean; paths?: number; width?: number; height?: number; um?: [number, number, number]; /** So many pictures of the flight from `field` to here, in one sheet of `across`, and how much each differs from the one before moved by the zoom between them. */ film?: { to: number; count: number; across: number } }
let device: GPUDevice | null = null, pass: BodyPass | null = null; const errors: string[] = [];
interface Drawn { data: Uint8ClampedArray<ArrayBuffer>; w: number; h: number; info: Record<string, unknown> }
async function one(v: View): Promise<Drawn> {
  const t0 = performance.now(), w = v.width ?? 640, h = v.height ?? 480, k = MILKY_WAY_KPC_PER_UNIT, S = sceneOf(v.scene)!, scene = smallScene(S), fov = v.fov ?? S.fov;
  if (v.living) for (const b of scene.spheres) if (b.planet) globeOf(b.planet, b.radiusM);
  if (!v.living) for (const b of scene.spheres) { delete b.planet; delete b.land; delete b.air; }
  if (!device) {
    device = await (await navigator.gpu.requestAdapter())!.requestDevice(); device.addEventListener('uncapturederror', e => errors.push((e as GPUUncapturedErrorEvent).error.message.slice(0, 900)));
    pass = new BodyPass(device); pass.landLayers = 2; const jobs = new Jobs(workerCrew(() => new Worker(new URL('../../src/kinds/worker.ts', import.meta.url), { type: 'module' }))); pass.jobs = () => jobs;
    const lands = new Map<string, World>(); pass.makePage = q => { const n = JSON.stringify([q.land, q.radiusM]); let x = lands.get(n); if (!x) lands.set(n, x = world(q.land, q.radiusM)); return makePage(x, q.face, q.level, q.i, q.j); };
  }
  const dev = device, P = pass!, frames = flightFrames(k, systemFrames(scene)), field = v.field ?? S.field, camera: CameraState = Object.assign(defaultCamera(w, h), cameraAt(poseAt(LADDERS[S.thing], field, halfOf(w, h, fov), v.off), frameOf(scene, frames, scene.small![0]!), frames), { width: w, height: h, fovYDeg: fov, focalLength_mm: undefined });
  await P.compile(); await P.prepare(scene); P.scene = scene; P.size(w, h);
  const um = v.um ?? [0.61, 0.55, 0.465], bands = { channels: um.map(x => [[x, 1] as [number, number]]), z: 0 }, seen = globalThis as { __smallReady?: boolean };
  SmallLayer.stills = !v.keys;
  let n = 0; const until = performance.now() + 150000;
  // The view's own page is asked for when the eye has stood still; a cut counts as that.
  for (; performance.now() < until; n++) {
    P.write(camera, frames, 1e9, 1, bands, Infinity);
    const e = dev.createCommandEncoder(); P.encode(e); dev.queue.submit([e.finish()]); await dev.queue.onSubmittedWorkDone();
    if (!P.partsWaited && n > 2 && (seen.__smallReady || v.paths && n > v.paths)) break;
    await new Promise(r => setTimeout(r, v.paths ? 0 : 60));
  }
  const read = dev.createComputePipeline({ layout: 'auto', compute: { entryPoint: 'm', module: dev.createShaderModule({ code: `@group(0) @binding(0) var a: texture_2d<u32>; @group(0) @binding(1) var<storage, read_write> o: array<vec4u>; @group(0) @binding(2) var t: texture_2d<f32>; @group(0) @binding(3) var d: texture_2d<f32>;
    @compute @workgroup_size(8, 8) fn m(@builtin(global_invocation_id) i: vec3u) { let s = textureDimensions(a); if (any(i.xy >= s)) { return; } o[i.y * s.x + i.x] = vec4u(textureLoad(a, i.xy, 0).x, bitcast<u32>(textureLoad(t, i.xy, 0).g), bitcast<u32>(textureLoad(d, i.xy, 0).x), 0u); }` }) } });
  const out = dev.createBuffer({ size: w * h * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }), back = dev.createBuffer({ size: w * h * 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), q = dev.createCommandEncoder(), p = q.beginComputePass();
  p.setPipeline(read); p.setBindGroup(0, dev.createBindGroup({ layout: read.getBindGroupLayout(0), entries: [{ binding: 0, resource: P.light.createView() }, { binding: 1, resource: { buffer: out } }, { binding: 2, resource: P.through.createView() }, { binding: 3, resource: P.dist.createView() }] })); p.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8)); p.end(); q.copyBufferToBuffer(out, 0, back, 0, w * h * 16); dev.queue.submit([q.finish()]);
  await back.mapAsync(GPUMapMode.READ); const words = new Uint32Array(back.getMappedRange().slice(0)); back.destroy(); out.destroy();
  const W = scene.spheres.find(x => x.id === 'world')!, sun = scene.spheres[0]!, d = Math.hypot(...W.position.map((x, i) => x - sun.position[i]!)), white = um.map(x => radiance(sun.temperatureK, x) * (sun.radiusM / d) ** 2 * (Math.PI / 648000) ** 2), light = unpackLight(Uint32Array.from({ length: w * h }, (_, i) => words[4 * i]!)), far = new Float32Array(words.buffer), focal = cameraFocalPx(camera), data = new Uint8ClampedArray(4 * w * h);
  let bad = 0, covered = 0;
  for (let i = 0; i < w * h; i++) {
    const wide = (1 + (((i % w) + 0.5 - w / 2) ** 2 + (Math.floor(i / w) + 0.5 - h / 2) ** 2) / focal ** 2) ** 1.5;
    if (far[4 * i + 1]! < 0.01) covered++;
    for (let c = 0; c < 3; c++) { const x = light[4 * i + c]! / white[c]! * wide; if (!Number.isFinite(x)) bad++; data[4 * i + c] = 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.min(1, x) ** (1 / 2.4) - 0.055); } data[4 * i + 3] = 255;
  }
  const mid = Math.floor(h / 2) * w + Math.floor(w / 2);
  return { data, w, h, info: { field, passes: n, s: Math.round((performance.now() - t0) / 100) / 10, parts: P.parts, ready: seen.__smallReady, covered: Math.round(covered / w / h * 1000) / 1000, km: far[4 * mid + 2], bad, errors: errors.splice(0) } };
}
/** clip.py, jumps: the mean change of brightness, 0 to 1, between a picture and the one before it, that enlarged by the zoom between them; both a little blurred. */
function jump(a: Drawn, b: Drawn, zoom: number): number {
  const { w, h } = a, grey = (d: Drawn, x: number, y: number) => { let s = 0, n = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const p = Math.min(w - 1, Math.max(0, Math.round(x) + i)), q = Math.min(h - 1, Math.max(0, Math.round(y) + j)), o = 4 * (q * w + p); s += d.data[o]! + d.data[o + 1]! + d.data[o + 2]!; n += 765; } return s / n; };
  let sum = 0, n = 0; for (let y = 2; y < h - 2; y += 2) for (let x = 2; x < w - 2; x += 2) { sum += Math.abs(grey(b, x, y) - grey(a, w / 2 + (x - w / 2) / zoom, h / 2 + (y - h / 2) / zoom)); n++; }
  return sum / n;
}
export async function draw(v: View): Promise<{ b64: string; info: object }> {
  const all: Drawn[] = [], jumps: number[] = [], F = v.film, S = sceneOf(v.scene)!, first = v.field ?? S.field, fields = F ? Array.from({ length: F.count }, (_, i) => first * (F.to / first) ** (i / (F.count - 1))) : [first];
  for (const field of fields) { all.push(await one({ ...v, field })); const n = all.length; if (n > 1) jumps.push(jump(all[n - 2]!, all[n - 1]!, fields[n - 2]! / field)); }
  const { w, h, info } = all[0]!, across = F?.across ?? 1, to = new OffscreenCanvas(w * across, h * Math.ceil(all.length / across)), g = to.getContext('2d')!;
  all.forEach((d, i) => g.putImageData(new ImageData(d.data, w, h), i % across * w, Math.floor(i / across) * h));
  const b = new Uint8Array(await (await to.convertToBlob({ type: 'image/png' })).arrayBuffer()); let t = ''; for (let i = 0; i < b.length; i += 8192) t += String.fromCharCode(...b.subarray(i, i + 8192));
  const order = jumps.map((x, i) => [x, fields[i + 1]!] as const).sort((p, q) => q[0] - p[0]), short = (x: number) => Number(x.toPrecision(3));
  return { b64: btoa(t), info: F ? { pictures: all.length, errors: all.flatMap(d => d.info.errors as string[]), bad: all.reduce((a, d) => a + (d.info.bad as number), 0), middle: short(order[Math.floor(order.length / 2)]![0]), worst: order.slice(0, 5).map(([x, f]) => [short(x), short(f)]) } : { ...info, bad: info.bad } };
}
