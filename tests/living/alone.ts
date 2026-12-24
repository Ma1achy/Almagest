/** A living planet drawn by the engine's own body pass and nothing else (no galaxy, telescope or film): quick looks and numbers. Imported by a page served by vite (tools/living/alone.mjs). */
import { cameraFocalPx, defaultCamera, type CameraState } from '../../src/core/camera';
import { convertVector } from '../../src/core/frames';
import { MILKY_WAY_KPC_PER_UNIT } from '../../src/photometric/milky-way';
import { BodyPass } from '../../src/photometric/body/pass';
import { radiance } from '../../src/photometric/body/planck';
import { systemFrames, twoSuns, AU_M, type BodyScene } from '../../src/photometric/body/scene';
import { makePage } from '../../src/photometric/body/land/page';
import { world, groundHeight, type World } from '../../src/photometric/body/land/relief';
import { finestLevel } from '../../src/photometric/body/land/cube';
import { livingScene } from '../../src/photometric/body/living/scenes';
import { globeOf } from '../../src/photometric/body/living/relief';
import type { Planet, WorldName } from '../../src/photometric/body/living/record';
import type { V3 } from '../../src/photometric/body/light';
import { flightFrames } from '../../src/photometric/scene/frames';
import { steps } from '../../src/universe/clock';
import { cross, place, unit } from '../body/poses';

export interface View { world: WorldName | 'two-suns'; change?: Partial<Planet>; /** degrees of the sun over the horizon below the eye, and towards the pole */ sun?: number; north?: number; west?: boolean; /** longitude, latitude instead */ place?: [number, number]; height: number; turn?: number; pitch?: number; fov?: number; hours?: number; um?: V3; stops?: number; fine?: boolean; /** Views looked at before this one, by the same pass. */ after?: View[]; width?: number; height_px?: number }
const add = (a: V3, b: V3, t = 1): V3 => [a[0] + t * b[0], a[1] + t * b[1], a[2] + t * b[2]], dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The scene and camera of a view; `sized`: the picture. */
export function viewOf(v: View, k: number, width: number, height: number): { scene: BodyScene; camera: CameraState; ground: number; at: [number, number] } {
  const scene = v.world === 'two-suns' ? twoSuns() : livingScene(v.world, v.change); scene.time = steps(3600 * (v.hours ?? 0));
  const w = scene.spheres.find(x => x.id === 'world')!, R = w.radiusM, rad = Math.PI / 180, sun = unit(add(scene.spheres[0]!.position, w.position, -1)), pole = unit(w.spin!.pole);
  if (w.planet && !w.planet.giant) globeOf(w.planet, R);
  const solid = systemFrames(scene).solid.find(x => x.frame.id.endsWith('/world'))!, north0 = unit(add(pole, sun, -dot(pole, sun))), side = unit(cross(north0, sun));
  let up: V3;
  if (v.place) { const [lo, la] = v.place.map(x => x * rad) as [number, number]; up = unit([...convertVector([Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)], solid.ground, scene.frame)] as V3); }
  else { const h = (90 - (v.sun ?? 40)) * rad, e = (v.north ?? 20) * rad; up = unit(add(add(sun.map(x => x * Math.cos(h)) as V3, side, Math.sin(h) * Math.cos(e) * (v.west ? -1 : 1)), north0, Math.sin(h) * Math.sin(e))); }
  const down = unit([...convertVector(up, scene.frame, solid.ground)] as V3), high = w.land && v.height < 60 ? Math.max(0, groundHeight(world(w.land, R), Math.max(finestLevel(R) - 8, 0))(down)) : 0, eye = add(w.position, up, R + high + v.height * 1e3);
  let look = up.map(x => -x) as V3, top = Math.abs(dot(up, pole)) > 0.95 ? side : pole;
  if (v.pitch !== undefined) { const to = unit(add(sun, up, -dot(sun, up))), left = unit(cross(up, to)), a = (v.turn ?? 0) * rad, q = v.pitch * rad, way = add(to.map(x => x * Math.cos(a)) as V3, left, Math.sin(a)); look = add(way.map(x => x * Math.cos(q)) as V3, up, Math.sin(q)); top = up; }
  const camera = Object.assign(defaultCamera(width, height), place(scene, k, eye, look, top, v.fov ?? 50), { width, height, focalLength_mm: undefined });
  return { scene, camera, ground: Math.round(high), at: [Math.round(Math.atan2(down[1], down[0]) / rad * 10) / 10, Math.round(Math.asin(down[2]) / rad * 10) / 10] };
}

let device: GPUDevice | null = null; const errors: string[] = [], lands = new Map<string, World>();
let pass: BodyPass | null = null;
interface Drawn { rgb: Float32Array; w: number; h: number; hash: string; ground: number; at: [number, number]; kelvin?: number[]; frames: number; pages: number; levels: string; compiled: number; settled: number; traced: number; bad: number; bytes: object; errors: string[]; au: number }
/** Linear light of the picture over that of a white wall in the first sun, three channels a pixel, row by row; and what it took. */
export async function draw(v: View): Promise<Drawn> {
  for (const x of v.after ?? []) await draw({ ...x, width: v.width, height_px: v.height_px });
  const t0 = performance.now(), w = v.width ?? 320, h = v.height_px ?? 200, k = MILKY_WAY_KPC_PER_UNIT;
  if (!device) { device = await (await navigator.gpu.requestAdapter())!.requestDevice(); device.addEventListener('uncapturederror', e => errors.push((e as GPUUncapturedErrorEvent).error.message.slice(0, 600))); }
  const dev = device, { scene, camera, ground, at } = viewOf(v, k, w, h);
  pass ??= new BodyPass(dev); pass.landLayers = 2;
  pass.makePage = q => { const n = JSON.stringify([q.land, q.radiusM]); let x = lands.get(n); if (!x) lands.set(n, x = world(q.land, q.radiusM)); return makePage(x, q.face, q.level, q.i, q.j); };
  // The trace with a planet's parts is made with the first scene that has them: without waiting, the picture is of a plain ball.
  const compiled = await (async () => { await pass!.compile(); await pass!.prepare(scene); pass!.scene = scene; pass!.size(w, h); return performance.now() - t0; })();
  pass.scene = scene; pass.size(w, h);
  const um = v.um ?? [0.61, 0.547, 0.462], frames = flightFrames(k, systemFrames(scene)), bands = { channels: um.map(x => [[x, 1] as [number, number]]), z: 0 };
  let n = 0;
  const seen = globalThis as { __livingReady?: boolean; __livingSeen?: boolean };
  for (let until = 0; ; n++) {
    pass.write(camera, frames, 1e9, 1, bands); until ||= performance.now() + 100000;
    if (seen.__livingReady === false && !(seen.__livingSeen && !v.fine) && performance.now() < until) { const e = dev.createCommandEncoder(); pass.encodeLife(e); dev.queue.submit([e.finish()]); await dev.queue.onSubmittedWorkDone(); await new Promise(r => setTimeout(r, 30)); continue; }
    break;
  }
  const settled = performance.now() - t0, e = dev.createCommandEncoder(); pass.encode(e); dev.queue.submit([e.finish()]); await dev.queue.onSubmittedWorkDone();
  const traced = performance.now() - t0, read = dev.createComputePipeline({ layout: 'auto', compute: { entryPoint: 'm', module: dev.createShaderModule({ code: `@group(0) @binding(0) var a: texture_2d<u32>; @group(0) @binding(1) var<storage, read_write> o: array<vec4u>; @group(0) @binding(2) var t: texture_2d<f32>; @group(0) @binding(3) var d: texture_2d<f32>;
    @compute @workgroup_size(8, 8) fn m(@builtin(global_invocation_id) i: vec3u) { let s = textureDimensions(a); if (any(i.xy >= s)) { return; } o[i.y * s.x + i.x] = vec4u(textureLoad(a, i.xy, 0).x, bitcast<u32>(textureLoad(t, i.xy, 0).g), bitcast<u32>(textureLoad(d, i.xy, 0).x), 0u); }` }) } });
  const out = dev.createBuffer({ size: w * h * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }), back = dev.createBuffer({ size: w * h * 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), q = dev.createCommandEncoder(), p = q.beginComputePass();
  p.setPipeline(read); p.setBindGroup(0, dev.createBindGroup({ layout: read.getBindGroupLayout(0), entries: [{ binding: 0, resource: pass.light.createView() }, { binding: 1, resource: { buffer: out } }, { binding: 2, resource: pass.through.createView() }, { binding: 3, resource: pass.dist.createView() }] })); p.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8)); p.end(); q.copyBufferToBuffer(out, 0, back, 0, w * h * 16); dev.queue.submit([q.finish()]);
  await back.mapAsync(GPUMapMode.READ); const words = new Uint32Array(back.getMappedRange().slice(0)); back.destroy(); out.destroy();
  const { unpackLight } = await import('../../src/photometric/gpu/packed-light'), W = scene.spheres.find(x => x.id === 'world')!, S = scene.spheres[0]!, d = Math.hypot(...add(W.position, S.position, -1));
  // White: a matt wall that sends back all of the first sun's light; the view's pixels are of one arcsecond squared by the call above.
  const sr = (Math.PI / 648000) ** 2, white = um.map(x => radiance(S.temperatureK, x) * (S.radiusM / d) ** 2 * sr), rgb = new Float32Array(3 * w * h); let bad = 0;
  const light = unpackLight(Uint32Array.from({ length: w * h }, (_, i) => words[4 * i]!));
  // The pass gives light a pixel, and pixels off the middle see less of the sky.
  const focal = cameraFocalPx(camera);
  for (let i = 0; i < w * h; i++) { const wide = (1 + (((i % w) + 0.5 - w / 2) ** 2 + (Math.floor(i / w) + 0.5 - h / 2) ** 2) / focal ** 2) ** 1.5; for (let c = 0; c < 3; c++) { const x = light[4 * i + c]! / white[c]! * wide; if (!Number.isFinite(x)) bad++; rgb[3 * i + c] = x; } }
  // Where a picture is heat: the warmth of a black body as bright as each pixel of the middle channel, K, at the 2nd, 25th, 50th, 75th and 98th hundredth of the pixels with light.
  const T = um[1]! > 3 ? Array.from({ length: w * h }, (_, i) => rgb[3 * i + 1]! * white[1]! / sr).filter(x => x > 0).map(L => { let a = 3, b = 2000; for (let k = 0; k < 40; k++) { const m = (a + b) / 2; if (radiance(m, um[1]!) < L) a = m; else b = m; } return a; }).sort((a, b) => a - b) : [];
  const kelvin = T.length ? [0.02, 0.25, 0.5, 0.75, 0.98].map(q => Math.round(T[Math.floor(q * T.length)]!)) : undefined;
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', rgb.buffer as ArrayBuffer))].slice(0, 8).map(x => x.toString(16).padStart(2, '0')).join('');
  return { rgb, w, h, hash, ground, at, kelvin, frames: n, pages: pass.land.made.pages, levels: [...pass.land.table.byLevel].join(' '), compiled: Math.round(compiled), settled: Math.round(settled - compiled), traced: Math.round(traced - settled), bad, bytes: { clouds: pass.life?.clouds.passes?.bytes, waves: pass.life?.waves.bytes }, errors: errors.splice(0), au: AU_M };
}
/** As a picture: exposed on its brighter parts, or by `stops` over a white wall in the sun; a plain film curve. */
export async function png(v: View): Promise<{ b64: string; info: object }> {
  const { rgb, w, h, ...info } = await draw(v), lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) lum[i] = 0.25 * rgb[3 * i]! + 0.65 * rgb[3 * i + 1]! + 0.1 * rgb[3 * i + 2]!;
  const lit = [...lum].filter(x => x > 1e-9).sort((a, b) => a - b), key = lit[Math.floor(0.97 * lit.length)] ?? 1, gain = v.stops !== undefined ? 2 ** v.stops : 0.95 / key, data = new Uint8ClampedArray(4 * w * h);
  for (let i = 0; i < w * h; i++) { for (let c = 0; c < 3; c++) { const x = rgb[3 * i + c]! * gain, y = x * (1 + x / 6) / (1 + 0.72 * x); data[4 * i + c] = 255 * Math.min(1, y) ** (1 / 2.2); } data[4 * i + 3] = 255; }
  const to = new OffscreenCanvas(w, h); to.getContext('2d')!.putImageData(new ImageData(data, w, h), 0, 0);
  const b = new Uint8Array(await (await to.convertToBlob({ type: 'image/png' })).arrayBuffer()); let t = ''; for (let i = 0; i < b.length; i += 8192) t += String.fromCharCode(...b.subarray(i, i + 8192));
  return { b64: btoa(t), info: { ...info, stops: Math.round(Math.log2(gain) * 10) / 10 } };
}
