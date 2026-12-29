/** The body pass alone with the light of docs/ports/port-engine-light.md: quick pictures, and its numbers against the slow answer on the processor. Imported by a page served by vite (tools/light/alone.mjs). */
import { defaultCamera, type CameraState } from '../../src/core/camera';
import { convertVector } from '../../src/core/frames';
import { MILKY_WAY_KPC_PER_UNIT } from '../../src/photometric/milky-way';
import { BodyPass, bodyTraceCode } from '../../src/photometric/body/pass';
import { groundOpen, sunviewPart } from '../../src/photometric/body/sunview';
import { radiance } from '../../src/photometric/body/planck';
import { systemFrames, twoSuns, type BodyScene } from '../../src/photometric/body/scene';
import { makePage } from '../../src/photometric/body/land/page';
import { heightsOf } from '../../src/photometric/body/arrive';
import { world, type World } from '../../src/photometric/body/land/relief';
import type { V3 } from '../../src/photometric/body/light';
import type { Lamp } from '../../src/photometric/body/lamps';
import { answer, type StandJob } from '../../src/photometric/body/arrive-worker';
import { viewAxes } from '../../src/photometric/body/frame';
import { flightFrames } from '../../src/photometric/scene/frames';
import { FILM, GREY, filmTone, filmUse, litKey } from '../../src/graph/film-curve';
import { litBalls, skySide, sunGlare } from '../../src/photometric/body/develop';
import { steps } from '../../src/universe/clock';
import { cross, place, unit } from '../body/poses';

/** sun: height of the first sun over the horizon below the eye, degrees; north: that place's way round the line to the sun; high: km over the ground; turn: from the sun's direction, to the left; one: leave the second sun out; dusty: times the usual dust; plain: without views from the suns; veil: text of veil_on. */
export interface View { /** degrees from east towards north, instead of turn */ heading?: number; sun: number; north?: number; high: number; turn?: number; pitch?: number; fov?: number; hours?: number; one?: boolean; dusty?: number; plain?: boolean; veil?: string; /** the place, on the ground's axes, instead of sun and north */ at?: V3; /** lamps of a town of so many people about the place, seen from `away` km */ town?: number; width?: number; height?: number; zone?: number }
const add = (a: V3, b: V3, t = 1): V3 => [a[0] + t * b[0], a[1] + t * b[1], a[2] + t * b[2]], dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!, rad = Math.PI / 180;
export function sceneOf(v: View): BodyScene {
  const s = twoSuns(); s.time = steps(3600 * (v.hours ?? 0)); if (v.one) s.spheres.splice(1, 1); s.spheres = s.spheres.filter(x => x.id !== 'moon');
  const w = s.spheres.find(x => x.id === 'world')!; if (v.dusty) w.air = { ...w.air!, dust: { ...w.air!.dust, depth: w.air!.dust.depth * v.dusty } }; return s;
}
/** Street lamps along bent ways round a middle 3 km ahead (east), thinner outwards: one for every eight people. */
export function town(mid: V3, R: number, h: (d: V3) => number, people: number): Lamp[] {
  const east = unit(cross([0, 0, 1], mid)), north = cross(mid, east), n = Math.min(Math.round(people / 8), 4000), out: Lamp[] = [], wide = 6 * Math.sqrt(people), z = h(mid);
  for (let i = 0; i < n; i++) { const way = i % 14, q = Math.sqrt((Math.floor(i / 14) + .5) / (n / 14)), a = way * .4488 + .9 * Math.sin(3 * q + way), r = wide * q * q, d = unit(add(add(mid, east, (3000 + r * Math.cos(a)) / R), north, r * Math.sin(a) / R)); out.push({ at: d.map(x => x * (R + z + 8)) as V3, lumens: 9000, kelvin: i % 9 ? 2200 : 4000, radiusM: .15 }); }
  return out;
}
let height: ((d: V3) => number) | undefined;
export function heights(R: number): (d: V3) => number { if (!height) { const h = heightsOf(world(sceneOf({ sun: 0, high: 0 }).spheres.find(x => x.id === 'world')!.land!, R), R); height = d => h(d, 250); } return height; }
export function viewOf(v: View, w: number, h: number): { scene: BodyScene; camera: CameraState; ground: number } {
  const scene = sceneOf(v), b = scene.spheres.find(x => x.id === 'world')!, R = b.radiusM, sun = unit(add(scene.spheres[0]!.position, b.position, -1)), pole = unit(b.spin!.pole), solid = systemFrames(scene).solid.find(x => x.frame.id.endsWith('/world'))!;
  const north0 = unit(add(pole, sun, -dot(pole, sun))), side = unit(cross(north0, sun)), a = (90 - v.sun) * rad, e = (v.north ?? 20) * rad, up = v.at ? unit([...convertVector(unit(v.at), solid.ground, scene.frame)] as V3) : unit(add(add(sun.map(x => x * Math.cos(a)) as V3, side, Math.sin(a) * Math.cos(e)), north0, Math.sin(a) * Math.sin(e)));
  if (v.town) b.lamps = town(unit([...convertVector(up, scene.frame, solid.ground)] as V3), R, heights(R), v.town);
  const ground = heights(R)(unit([...convertVector(up, scene.frame, solid.ground)] as V3)), eye = add(b.position, up, R + ground + v.high * 1e3), to = unit(add(sun, up, -dot(sun, up))), left = unit(cross(up, to)), t = (v.turn ?? 0) * rad, q = (v.pitch ?? 0) * rad;
  let way = add(to.map(x => x * Math.cos(t)) as V3, left, Math.sin(t)); if (v.heading !== undefined) { const g = unit([...convertVector(up, scene.frame, solid.ground)] as V3), pg = unit([...convertVector(pole, scene.frame, solid.ground)] as V3), east = unit(cross(pg, g)), north = cross(g, east), h = v.heading * rad; way = unit([...convertVector(add(east.map(x => x * Math.cos(h)) as V3, north, Math.sin(h)), solid.ground, scene.frame)] as V3); }
  const look = add(way.map(x => x * Math.cos(q)) as V3, up, Math.sin(q));
  return { scene, ground, camera: Object.assign(defaultCamera(w, h), place(scene, MILKY_WAY_KPC_PER_UNIT, eye, look, up, v.fov ?? 55), { width: w, height: h, focalLength_mm: undefined }) };
}
let dev: GPUDevice | null = null, passes = new Map<string, BodyPass>(); const errors: string[] = [], lands = new Map<string, World>();
/** Nine waves a channel, as the eye's broad bands have: one alone would show the rings that grains of one size make. */
const bands = { channels: [0.61, 0.547, 0.462].map(x => Array.from({ length: 9 }, (_, i) => [x * (0.9 + 0.025 * i), 1 / 9] as [number, number])), z: 0 };
async function ready(v: View, w: number, h: number) {
  if (!dev) { dev = await (await navigator.gpu.requestAdapter())!.requestDevice(); dev.addEventListener('uncapturederror', e => errors.push((e as GPUUncapturedErrorEvent).error.message.slice(0, 900))); }
  const key = v.plain ? 'plain' : v.veil ?? '', made = passes.get(key), pass = made ?? new BodyPass(dev); passes.set(key, pass);
  if (!made) { pass.landLayers = 2; pass.hazeShadows = !v.plain; pass.veil = v.veil; pass.makePage = q => { const n = JSON.stringify([q.land, q.radiusM]); let x = lands.get(n); if (!x) lands.set(n, x = world(q.land, q.radiusM)); return makePage(x, q.face, q.level, q.i, q.j); }; await pass.compile(); }
  const all = viewOf(v, w, h), frames = flightFrames(MILKY_WAY_KPC_PER_UNIT, systemFrames(all.scene)); pass.scene = all.scene; pass.size(w, h);
  const write = () => pass.write(all.camera, frames, 1e9, 1, bands); write();
  // The parts' shaders are made in the background: the picture is asked for when they are there.
  for (const t = performance.now(); pass.partsWaited && performance.now() - t < 6e5;) { await new Promise(go => setTimeout(go, 20)); write(); }
  if (pass.partsWaited) throw new Error(`Still waiting for ${pass.parts}`); return { ...all, pass, frames };
}
async function readBack(code: string, entries: GPUBindGroupEntry[], n: number, bytes: number, into: number): Promise<ArrayBuffer> {
  const d = dev!, pipe = d.createComputePipeline({ layout: 'auto', compute: { entryPoint: 'm', module: d.createShaderModule({ code }) } }), out = d.createBuffer({ size: bytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }), back = d.createBuffer({ size: bytes, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), q = d.createCommandEncoder(), p = q.beginComputePass();
  p.setPipeline(pipe); p.setBindGroup(0, d.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [...entries, { binding: into, resource: { buffer: out } }] })); p.dispatchWorkgroups(n); p.end(); q.copyBufferToBuffer(out, 0, back, 0, bytes); d.queue.submit([q.finish()]);
  await back.mapAsync(GPUMapMode.READ); const o = back.getMappedRange().slice(0); back.destroy(); out.destroy(); return o;
}
/** Linear light over that of a white wall in the first sun. */
export async function draw(v: View) {
  const w = v.width ?? 480, h = v.height ?? 300, { pass, scene, camera, ground } = await ready(v, w, h), e = dev!.createCommandEncoder(), due = pass.suns?.views.due ?? 0, t = performance.now(); pass.encode(e); dev!.queue.submit([e.finish()]); await dev!.queue.onSubmittedWorkDone();
  const words = new Uint32Array(await readBack(`@group(0) @binding(0) var a: texture_2d<u32>; @group(0) @binding(1) var<storage, read_write> o: array<vec4u>;
    @compute @workgroup_size(64) fn m(@builtin(global_invocation_id) i: vec3u) { let s = textureDimensions(a); if (i.x >= s.x * s.y) { return; } o[i.x] = textureLoad(a, vec2u(i.x % s.x, i.x / s.x), 0); }`, [{ binding: 0, resource: pass.light.createView() }], Math.ceil(w * h / 64), w * h * 16, 1));
  const { unpackLight } = await import('../../src/photometric/gpu/packed-light'), light = unpackLight(Uint32Array.from({ length: w * h }, (_, i) => words[4 * i]!)), b = scene.spheres.find(x => x.id === 'world')!, S = scene.spheres[0]!, d = Math.hypot(...add(b.position, S.position, -1)), sr = (Math.PI / 648000) ** 2, white = [0.61, 0.547, 0.462].map(x => radiance(S.temperatureK, x) * (S.radiusM / d) ** 2 * sr), rgb = new Float32Array(3 * w * h);
  let bad = 0; for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) { const x = light[4 * i + c]! / white[c]!; if (!Number.isFinite(x)) bad++; rgb[3 * i + c] = x; }
  return { rgb, w, h, ground: Math.round(ground), sheets: due, use: filmUse(litBalls(pass.frame!, camera)), glare: sunGlare(pass.frame!, camera, 1), over: skySide(pass.frame!, camera, 1), bad, ms: Math.round(performance.now() - t), errors: errors.splice(0) };
}
/** Means of the light over 12 x 6 blocks of the picture, three numbers a block. */
export const blocks = (rgb: ArrayLike<number>, w: number, h: number): number[] => { const out = new Float64Array(3 * 72); for (let i = 0; i < w * h; i++) { const b = Math.floor(Math.floor(i / w) * 6 / h) * 12 + Math.floor(i % w * 12 / w); for (let c = 0; c < 3; c++) out[3 * b + c]! += rgb[3 * i + c]! * 72 / (w * h); } return Array.from(out, x => +x.toPrecision(5)); };
/** The light itself, for a comparison of two versions of the engine. `whole`: every pixel's three numbers too. */
export async function numbers(v: View & { whole?: boolean }) { const { rgb, ...r } = await draw(v); return { ...r, blocks: blocks(rgb, r.w, r.h), ...v.whole ? { rgb: Array.from(rgb, x => +x.toPrecision(7)) } : {} }; }
/** Developed by the display's own curve, on the processor. */
export async function png(v: View): Promise<{ b64: string; info: object }> {
  const { rgb, w, h, use, glare, over, ...info } = await draw(v), y = new Float32Array(w * h); for (let i = 0; i < w * h; i++) y[i] = .2126 * rgb[3 * i]! + .7152 * rgb[3 * i + 1]! + .0722 * rgb[3 * i + 2]!;
  const metered = Array.from(y).filter((_, i) => !(glare[3] && Math.hypot(i % w - glare[0], Math.floor(i / w) - glare[1]) < .87 * glare[2]) && !(over[3] && i % 4 && over[0] * (i % w) + over[1] * Math.floor(i / w) + over[2] > 0)), key = litKey(metered), gain = GREY / key * 2 ** (v.zone ?? use.zone), data = new Uint8ClampedArray(4 * w * h), code = (x: number) => 255 * (x <= .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055); void FILM;
  for (let i = 0; i < w * h; i++) { const l = Math.max(y[i]! * gain, 1e-9), t = filmTone(l), pale = 1 - .92 * Math.min(1, Math.max(0, (t - .55) / .45)) ** 1.6; for (let c = 0; c < 3; c++) data[4 * i + c] = code(Math.min(1, Math.max(0, t * (1 + (rgb[3 * i + c]! * gain / l - 1) * pale)))); data[4 * i + 3] = 255; }
  const to = new OffscreenCanvas(w, h); to.getContext('2d')!.putImageData(new ImageData(data, w, h), 0, 0); const b = new Uint8Array(await (await to.convertToBlob({ type: 'image/png' })).arrayBuffer()); let t = ''; for (let i = 0; i < b.length; i += 8192) t += String.fromCharCode(...b.subarray(i, i + 8192));
  return { b64: btoa(t), info: { ...info, zone: v.zone ?? use.zone, key } };
}
/** What the sheets say of places in the air, against a walk towards the sun over the ground's own heights. */
export async function compareShadows(v: View, n = 1500) {
  const { pass, scene, camera, frames } = await ready(v, 64, 40), e = dev!.createCommandEncoder(); pass.encode(e); dev!.queue.submit([e.finish()]);
  const b = scene.spheres.find(x => x.id === 'world')!, R = b.radiusM / 1e3, row = pass.frame!.order.indexOf(b), solid = frames.solid!.find(x => x.frame.id.endsWith('/world'))!, axes = viewAxes(camera, frames, solid.ground!), H = heights(b.radiusM), to = (q: V3): V3 => add(add(axes[0]!.map(x => x * q[0]) as V3, axes[1]!, q[1]), axes[2]!, q[2]);
  let s = 5; const rnd = () => (s = s * 48271 % 2147483647) / 2147483647, eye = pass.frame!.eyeKm[row]!.map(x => -x) as V3, places: V3[] = [], pairs = pass.frame!.pairs, o = (row * pass.frame!.order.length + pass.frame!.sourceRow[0]!) * 4, sun = unit([pairs[o]!, pairs[o + 1]!, pairs[o + 2]!]);
  while (places.length < n) { const far = 40 * rnd() ** 2, a = 6.283 * rnd(), side = unit(cross(unit(eye), [0.3, 0.5, 0.8])), p = unit(add(add(eye, side, far * Math.cos(a)), unit(cross(unit(eye), side)), far * Math.sin(a))), g = H(unit(to(p))) / 1e3; places.push(p.map(x => x * (R + g + 0.06 + 1.5 * rnd() ** 2)) as V3); }
  const data = new Float32Array(4 * n); places.forEach((p, i) => data.set(p, 4 * i)); const buf = dev!.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }); dev!.queue.writeBuffer(buf, 0, data);
  const text = bodyTraceCode([sunviewPart]), sheet = text.slice(text.indexOf('struct SunSheet'), text.indexOf('// The mean over a step of a ray')), got = new Float32Array(await readBack(`${sheet}
    @group(0) @binding(1) var<storage, read> at: array<vec4f>; @group(0) @binding(2) var<storage, read_write> o: array<vec2f>;
    @compute @workgroup_size(64) fn m(@builtin(global_invocation_id) i: vec3u) { if (i.x < ${n}u) { let s = sun_open(${row}u, 0u, at[i.x].xyz, false); o[i.x] = vec2f(s.ground, s.veil); } }`, [{ binding: 26, resource: { buffer: pass.suns!.views.sheets } }, { binding: 27, resource: pass.suns!.views.texture.createView({ dimension: '2d-array' }) }, { binding: 1, resource: { buffer: buf } }], Math.ceil(n / 64), 8 * n, 2)); buf.destroy();
  const top = Math.max(...Array.from({ length: 4000 }, (_, i) => { const z = 1 - 2 * (i + .5) / 4000, q = Math.sqrt(1 - z * z); return H([q * Math.cos(2.399963 * i), q * Math.sin(2.399963 * i), z]); })) / 1e3 + 1.5;
  let same = 0, dark = 0, both = 0; const bands = [6, 20, 60].map(km => ({ km, places: 0, agree: 0, inShadow: 0, found: 0 })); const way = unit(to(sun)); places.forEach((p, i) => { const true_ = groundOpen(to(p), way, R, top, d => H(d) / 1e3), g = got[2 * i]!; const z = bands.find(x => Math.hypot(...add(p, eye, -1)) < x.km) ?? bands[2]!; z.places++; if (true_ < .5) z.inShadow++; if (Math.abs(true_ - g) < .5) z.agree++; if (true_ < .5 && g < .5) z.found++; if (true_ < .5) dark++; if (Math.abs(true_ - g) < .5) same++; if (true_ < .5 && g < .5) both++; });
  const sunUp = 90 - Math.acos(dot(unit(eye), sun)) / rad; return { places: n, sunUp, wrongDark: (n * (1 - same / n) - (dark - both)) / n, agree: same / n, inShadow: dark / n, found: both / Math.max(dark, 1), bands, veil: got.filter((_, i) => i % 2 === 1).reduce((a, x) => a + x, 0) / n, errors: errors.splice(0) };
}
/** The chooser's picture of a stretch of the built-in world: the place it finds near `at`, at the hour it finds, drawn. */
export async function chosen(v: View & { reachM?: number }): Promise<{ b64: string; info: object }> {
  const s = sceneOf(v), b = s.spheres.find(x => x.id === 'world')!, solid = systemFrames(s).solid.find(x => x.frame.id.endsWith('/world'))!, on = (d: V3) => unit([...convertVector(d, s.frame, solid.ground)] as V3), pole = on(b.spin!.pole), rows = s.spheres.filter(x => x.albedo === undefined).map(x => { const d = add(x.position, b.position, -1); return { way: on(d), light: x.radiusM ** 2 * x.temperatureK ** 4 / dot(d, d) }; });
  const round = (w: V3, a: number): V3 => add(add(w.map(x => x * Math.cos(a)) as V3, cross(pole, w), Math.sin(a)), pole, dot(pole, w) * (1 - Math.cos(a)));
  const job: StandJob = { land: b.land!, near: unit(v.at!), reachM: v.reachM ?? 8000, pole, radiusM: b.radiusM, dayS: 86164, air: .15, half: (v.fov ?? 55) * rad / 2, seed: 1, most: 1, lifts: [2, 60, 600], lights: rows.map(r => r.light / rows[0]!.light), ways: rows.map(r => Array.from({ length: 193 }, (_, i) => round(r.way, 2 * Math.PI * i / 192))) }, t = performance.now(), best = answer(job)[0]!, ms = Math.round(performance.now() - t);
  // The view's turn is counted from the first sun; the stand's heading from the east.
  const p = await png({ ...v, at: best.place, high: best.high / 1e3, hours: best.wait / 3600, heading: best.heading, pitch: best.pitch } as View); return { b64: p.b64, info: { ...p.info, chosen: { wait: Math.round(best.wait), sunUp: best.sunUp, sunOff: best.sunOff, high: best.high, score: best.draft.score }, searchMs: ms } };
}
