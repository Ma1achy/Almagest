/** The shader's own light_at and trace on a device, against the CPU's. Imported by a page served by vite (tools/body/check.mjs). */
import { meterSubject } from '../../src/engine/camera/meter-subject';
import { bodyFrame } from '../../src/engine/body/frame';
import { lightAtPoint } from '../../src/engine/body/light-at-point';
import { bodyTraceCode } from '../../src/engine/body/pass';
import { systemFrames, twoSuns, type BodyScene } from '../../src/engine/body/scene';
import type { V3 } from '../../src/core/sunlight';
import { defaultCamera } from '../../src/core/camera';
import { MILKY_WAY_KPC_PER_UNIT } from '../../src/makers/galaxy/milky-way';
import { unpackLight } from '../../src/engine/gpu/packed-light';
import { BodyPass } from '../../src/engine/body/pass';
import { cameraFocalPx, cameraPlace, type CameraState } from '../../src/core/camera';
import { convert } from '../../src/core/frames';
import { groundView } from '../../src/engine/body/ground';
import { viewAxes } from '../../src/engine/body/frame';
import { resolveWgslModule } from '../../src/engine/gpu/wgsl-modules';
import groundWgsl from '../../src/kinds/planet/land/shaders/ground.wgsl?raw';
import { flightFrames } from '../../src/universe/scene-frames';
import { PHYSICAL_CAMERA_PRESETS } from '../../src/engine/camera/camera-optics';
import lightReading from '../../src/engine/camera/shaders/light-reading.wgsl?raw';
import autoExposure from '../../src/engine/camera/shaders/auto-exposure-hist.wgsl?raw';
import meterBins from '../../src/engine/camera/shaders/meter-bins.wgsl?raw';
import packedLight from '../../src/engine/volume/shaders/packed-light.wgsl?raw';
import splatTypes from '../../src/engine/points/shaders/splat-types.wgsl?raw';
import abi from '../../src/generated/shaders/abi.wgsl?raw';
import constants from '../../src/generated/shaders/constants.wgsl?raw';
import { TelescopeWings } from '../../src/engine/gpu/telescope-wings';
import { wingAt } from '../../src/engine/camera/observe/wings';
import { KM_PER_AU, lightAt } from '../../src/core/sunlight';
import { CELLS, STORE, nodeAt } from '../../src/core/cube';
import { bounds, type Page } from '../../src/kinds/planet/land/page';
import { reflectance } from '../../src/kinds/planet/land/spectra';
import type { PageJob } from '../../src/kinds/planet/land/work';
import { cross, flight, place, poses, sphere, turn, unit } from './poses';

/** The built-in system with plain spheres, no ground. */
function plainSuns(): BodyScene { const s = twoSuns(); for (const x of s.spheres) delete x.land; return s; }

/** Every sphere from everywhere, and closely where a source rises or a cover meets it. */
function points(scene: BodyScene, um: V3) {
  const cam = Object.assign(defaultCamera(1512, 945), poses(plainSuns(), MILKY_WAY_KPC_PER_UNIT).near);
  const f = bodyFrame(scene, cam, flightFrames(MILKY_WAY_KPC_PER_UNIT, systemFrames(scene)), { channels: um.map(x => [[x, 1]]), z: 0 }), at: { row: number; n: V3; k: number }[] = [];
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
  const { f, at } = points(plainSuns(), um);
  const code = bodyTraceCode() + `
struct Ask { normal: vec3f, word: u32 }
@group(1) @binding(0) var<storage, read> ask: array<Ask>;
@group(1) @binding(1) var<storage, read_write> found: array<vec4f>;
@compute @workgroup_size(64) fn probe(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&ask)) { return; }
  let a = ask[id.x];
  let l = light_at(BodyPoint(a.word >> 8u, a.normal, 0.0, 0.0), a.word & 255u);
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

/** One frame of the pass: the packed light and the coverage (0 to 1) of every pixel. */
async function traced(device: GPUDevice, pass: BodyPass, w: number, h: number) {
  // The planes are not made to be copied: read them through a shader.
  const read = device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code: `
@group(0) @binding(0) var t: texture_2d<u32>;
@group(0) @binding(1) var a: texture_2d<f32>;
@group(0) @binding(2) var<storage, read_write> o: array<vec2u>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x < ${w}u && id.y < ${h}u) { o[id.y * ${w}u + id.x] = vec2u(textureLoad(t, id.xy, 0).x, bitcast<u32>(textureLoad(a, id.xy, 0).a)); }
}` }), entryPoint: 'main' } });
  const words = device.createBuffer({ size: w * h * 8, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const back = device.createBuffer({ size: words.size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), enc = device.createCommandEncoder();
  pass.encode(enc);
  const p = enc.beginComputePass();
  p.setPipeline(read);
  p.setBindGroup(0, device.createBindGroup({ layout: read.getBindGroupLayout(0), entries: [{ binding: 0, resource: pass.light.createView() },
    { binding: 1, resource: pass.through.createView() }, { binding: 2, resource: { buffer: words } }] }));
  p.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8));
  p.end();
  enc.copyBufferToBuffer(words, 0, back, 0, words.size);
  device.queue.submit([enc.finish()]);
  await back.mapAsync(GPUMapMode.READ);
  const got = back.getMappedRange(), u = new Uint32Array(got), f = new Float32Array(got);
  const out = { light: new Uint32Array(w * h).map((_, i) => u[2 * i]!), cover: new Float32Array(w * h).map((_, i) => f[2 * i + 1]!) };
  words.destroy(); back.destroy();
  return out;
}

/** The thin lit rim of the moon, `phase` degrees from new: every pixel against the mean of the same picture 8 times as fine. */
export async function compareRim(phases = [150, 170, 176], radiusPx = 40) {
  const device = await (await navigator.gpu.requestAdapter())!.requestDevice(), errors: string[] = [], rows = [];
  device.addEventListener('uncapturederror', e => errors.push((e as GPUUncapturedErrorEvent).error.message));
  const scene = plainSuns(), k = MILKY_WAY_KPC_PER_UNIT, moon = sphere(scene, 'moon'), sun = sphere(scene, 'sun a');
  const to = sun.position.map((x, i) => x - moon.position[i]!) as V3, l = Math.hypot(...to), far = 40 * moon.radiusM, n = 128;
  const e = to.map(x => x / l) as V3, h = Math.hypot(e[0], e[1]), side: V3 = [-e[1] / h, e[0] / h, 0];
  const draw = async (phase: number, fine: number) => {
    const a = phase * Math.PI / 180, dir = e.map((x, i) => x * Math.cos(a) + side[i]! * Math.sin(a)) as V3, size = n * fine;
    const eye = dir.map((x, i) => moon.position[i]! + x * far) as V3;
    const cam = Object.assign(defaultCamera(size, size), place(scene, k, eye, dir.map(x => -x) as V3, [0, 0, 1], 2 * Math.atan(n / 2 / radiusPx / 40) * 180 / Math.PI));
    const pass = new BodyPass(device);
    pass.scene = scene;
    pass.size(size, size);
    pass.write(cam, flightFrames(k, systemFrames(scene)), 1, 1, { channels: [0.63, 0.53, 0.45].map(x => [[x, 1]]), z: 0 });
    const rgb = unpackLight((await traced(device, pass, size, size)).light), out = new Float64Array(n * n), step = rgb.length / (size * size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) out[Math.floor(y / fine) * n + Math.floor(x / fine)]! += rgb[(y * size + x) * step + 1]! / fine ** 2;
    pass.destroy();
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

/** Pages of a made-up ground: one substance (row 2 of the list, dust) everywhere, and this height (m) at a face and place on it. */
const madeUp = (height: (face: number, u: number, v: number) => number) => ({ face, level, i, j }: PageJob): Page => {
  const n = STORE * STORE, p: Page = { height: new Float32Array(2 * n), share: new Uint8Array(4 * n).map((_, k) => k % 4 === 2 ? 255 : 0), state: new Uint8Array(4 * n), cover: new Uint8Array(4 * n),
    horizon: new Int8Array(0), ...bounds(3.3895e6, face, level, i, j, (x, y) => height(face, nodeAt(level, i * CELLS + x), nodeAt(level, j * CELLS + y))), midM: 0, names: [0, 1, 2, 3, 4], rest: new Float32Array(8) };
  for (let y = 0; y < STORE; y++) for (let x = 0; x < STORE; x++) p.height[2 * (y * STORE + x)] = height(face, nodeAt(level, i * CELLS + x - 1), nodeAt(level, j * CELLS + y - 1));
  return p;
};

/** Even ground of one substance against the plain sphere of the same: light and cover of every pixel, whole, near and at the edge. */
export async function compareEvenGround() {
  const device = await (await navigator.gpu.requestAdapter())!.requestDevice(), errors: string[] = [], rows = [], w = 512, h = 320, k = MILKY_WAY_KPC_PER_UNIT;
  device.addEventListener('uncapturederror', e => errors.push((e as GPUUncapturedErrorEvent).error.message));
  const bands = { channels: [0.63, 0.53, 0.45].map(x => [[x, 1]] as [number, number][]), z: 0 };
  for (const pose of ['far', 'near', 'edges', 'shadow', 'ground']) {
    const draw = async (land: boolean) => {
      const scene = twoSuns(), world = sphere(scene, 'world'), pass = new BodyPass(device), from = poses(scene, k)[pose];   // before the hills go, on which the lowest eye stands
      // Air ends a ray at the ground or passes it by, and so has another cover over a plain sphere's soft edge: the ground alone.
      delete world.air;
      if (!land) { delete world.land; world.albedo = reflectance('dust', 0.53); }
      else pass.makePage = madeUp(() => 0);
      pass.scene = scene;
      pass.size(w, h);
      pass.write(Object.assign(defaultCamera(w, h), from), flightFrames(k, systemFrames(scene)), 1, 1, bands);
      const got = await traced(device, pass, w, h), rgb = unpackLight(got.light), step = rgb.length / (w * h);
      pass.destroy();
      return { light: got.cover.map((_, i) => rgb[i * step + 1]!), cover: got.cover };
    };
    const got = await draw(true), want = await draw(false), top = want.light.reduce((a, v, i) => want.cover[i]! > 0 ? Math.max(a, v) : a, 0);
    let light = 0, cover = 0, sum = 0, all = 0;
    want.light.forEach((v, i) => { light = Math.max(light, Math.abs(got.light[i]! - v) / top); cover = Math.max(cover, Math.abs(got.cover[i]! - want.cover[i]!)); sum += got.cover[i]! - want.cover[i]!; all += want.cover[i]!; });
    const off = [...want.light.keys()].filter(i => Math.abs(got.light[i]! - want.light[i]!) > 0.03 * top).map(i => [i % w, Math.floor(i / w), +(got.light[i]! / top).toFixed(3), +(want.light[i]! / top).toFixed(3), +got.cover[i]!.toFixed(2), +want.cover[i]!.toFixed(2)]);
    rows.push({ pose, worstLightOfTop: light, worstCover: cover, areaError: sum / Math.max(all, 1), pixelsOff: off.length, some: JSON.stringify(off.slice(0, 12)) });
  }
  device.destroy();
  return { rows, errors };
}

/** A ridge that crosses a sun's disc as seen from places behind it: the march of the shader against a fine one in double precision. */
export async function compareRidge() {
  const device = await (await navigator.gpu.requestAdapter())!.requestDevice(), errors: string[] = [], R = 3.3895e6, k = MILKY_WAY_KPC_PER_UNIT, LEVEL = 4;
  device.addEventListener('uncapturederror', e => errors.push((e as GPUUncapturedErrorEvent).error.message));
  const wave = (u: number) => 6000 * Math.exp(-(((u - 0.2) / 0.012) ** 2)), scene = twoSuns(), pass = new BodyPass(device);
  // As the pages hold it: straight between nodes.
  const height = (u: number) => { const x = (u + 1) * 512, i = Math.floor(x); return wave(i / 512 - 1) * (1 - x + i) + wave((i + 1) / 512 - 1) * (x - i); };
  pass.makePage = madeUp((face, u) => face === 0 ? wave(u) : 0);
  pass.keep = [1, 2, 3, LEVEL].flatMap(level => Array.from({ length: 4 ** level }, (_, n) => ({ ball: 0, face: 0, level, i: n % 2 ** level, j: n >> level })));
  pass.scene = scene;
  pass.size(8, 8);
  pass.write(Object.assign(defaultCamera(8, 8), poses(scene, k).near), flightFrames(k, systemFrames(scene)), 1, 1, { channels: [[[0.6, 1]], [[0.5, 1]], [[0.4, 1]]], z: 0 });
  const ask: number[] = [], want: number[] = [], width = 0.0045;
  // Places west of the ridge at v = 0; the sun over the ridge at heights about the one at which it is cut.
  for (let n = 0; n < 60; n++) {
    const u = 0.12 + n * 0.001, a0 = Math.atan(u), h0 = height(u);
    let edge = -1;
    for (let a = a0 + 2e-6; a < a0 + 0.3; a += 2e-6) { const q = R + height(Math.tan(a)), up = q * Math.cos(a - a0) - (R + h0); edge = Math.max(edge, up / Math.hypot(up, q * Math.sin(a - a0))); }
    const high = Math.asin(edge), p: V3 = [Math.cos(a0), Math.sin(a0), 0], way: V3 = [-Math.sin(a0), Math.cos(a0), 0];
    const slope = (height(u + 1e-4) - height(u - 1e-4)) / (R * 2e-4 * Math.cos(a0) ** 2);
    ask.push(...p, h0 / 1e3, ...p.map((x, i) => x * Math.sin(high) + way[i]! * Math.cos(high)), 0, ...way.map(x => x * slope), LEVEL);
    want.push(high);
  }
  const code = bodyTraceCode() + `
struct AskEdge { p: vec4f, sun: vec4f, slope: vec4f }
@group(1) @binding(0) var<storage, read> ask: array<AskEdge>;
@group(1) @binding(1) var<storage, read_write> found: array<f32>;
@compute @workgroup_size(1) fn probe(@builtin(global_invocation_id) id: vec3u) { let a = ask[id.x]; ground = 0u; found[id.x] = land_edge(a.p.xyz, a.p.xyz - lands.bodies[0].under, a.p.w, a.sun.xyz, a.slope.xyz, a.slope.w); }`;
  const pipe = device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code }), entryPoint: 'probe' } });
  const data = new Float32Array(ask), given = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(given, 0, data);
  const size = want.length * 4, found = device.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }), back = device.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const enc = device.createCommandEncoder(), p = enc.beginComputePass();
  p.setPipeline(pipe);
  p.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 8, resource: { buffer: pass.land.data } }, { binding: 9, resource: { buffer: pass.land.heads } },
    { binding: 10, resource: pass.land.sampler }, { binding: 11, resource: pass.land.tiles.height.createView({ dimension: '2d-array' }) }] }));
  p.setBindGroup(1, device.createBindGroup({ layout: pipe.getBindGroupLayout(1), entries: [{ binding: 0, resource: { buffer: given } }, { binding: 1, resource: { buffer: found } }] }));
  p.dispatchWorkgroups(want.length);
  p.end();
  enc.copyBufferToBuffer(found, 0, back, 0, size);
  device.queue.submit([enc.finish()]);
  await back.mapAsync(GPUMapMode.READ);
  const got = [...new Float32Array(back.getMappedRange())].map(x => Math.asin(x)), off = got.map((x, i) => (x - want[i]!) / width);
  // The share of a sun whose middle stands at the true edge is a half; the error in height moves it.
  const sun = { at: [0, 0, KM_PER_AU] as V3, radiusKm: width * KM_PER_AU, flux: [1, 1, 1] as V3, limb: [0, 0, 0] as V3, strips: 8 };
  const share = (up: number) => lightAt([Math.cos(up), 0, Math.sin(up)], 1, sun, []).share[1];
  pass.destroy(); device.destroy();
  return { errors, places: want.length, highestDeg: Math.max(...want) * 57.3, worstEdgeInSunRadii: Math.max(...off.map(Math.abs)), worstShare: Math.max(...off.map(x => Math.abs(share(-x * width) - 0.5))),
    worstStepBetweenPlaces: Math.max(...off.slice(1).map((x, i) => Math.abs(x - off[i]!))), off: off.map(x => +x.toFixed(3)) };
}

/** Walking and turning at `height` m above the ground: the horizon in every column against double precision, pixels. */
export async function compareHorizon(height = 10, steps = 60) {
  const device = await (await navigator.gpu.requestAdapter())!.requestDevice(), scene = plainSuns(), k = MILKY_WAY_KPC_PER_UNIT, w = 64, h = 512;
  const world = sphere(scene, 'world'), pass = new BodyPass(device), R = world.radiusM + height, rows = [];
  scene.spheres = scene.spheres.filter(s => s.id !== 'moon');
  pass.scene = scene;
  pass.size(w, h);
  for (const fov of [60, 1]) {
    let worst = 0, jitter = 0, last: number[] = [];
    for (let i = 0; i < steps; i++) {
      // A step of 1 cm along the ground and up, and a turn of a hundredth of a pixel.
      const a = 1 + i * .01 / R, up: V3 = [Math.cos(a), Math.sin(a), 0], tilt = Math.sqrt(2 * height / R) - i * 1e-2 * fov / h * Math.PI / 180;
      const eye = up.map((x, j) => world.position[j]! + x * (R + i * .01)) as V3;
      const look: V3 = [-up[1] * Math.cos(tilt) - up[0] * Math.sin(tilt), up[0] * Math.cos(tilt) - up[1] * Math.sin(tilt), .1 * fov / 60];
      const cam = Object.assign(defaultCamera(w, h), place(scene, k, eye, look, up, fov));
      pass.write(cam, flightFrames(k, systemFrames(scene)), 1, 1, { channels: [0.63, 0.53, 0.45].map(x => [[x, 1]]), z: 0 });
      const { cover } = await traced(device, pass, w, h), row = pass.frame!.order.findIndex(s => s.id === 'world'), c = pass.frame!.eyeKm[row]!;
      const d = Math.hypot(...c), focal = h / 2 / Math.tan(fov * Math.PI / 360), cosA = Math.sqrt((d - world.radiusM / 1e3) * (d + world.radiusM / 1e3)) / d;
      const off = Array.from({ length: w }, (_, x) => {
        let got = 0, lo = 0, hi = h;
        for (let y = 0; y < h; y++) got += 1 - cover[y * w + x]!;
        const px = (x + .5 - w / 2) / focal;
        for (let j = 0; j < 60; j++) {
          const y = (lo + hi) / 2, py = (y - h / 2) / focal;
          if ((px * c[0] + py * c[1] - c[2]) / d / Math.hypot(px, py, 1) > cosA) hi = y; else lo = y;
        }
        return got - lo;
      });
      worst = Math.max(worst, ...off.map(Math.abs));
      if (last.length) jitter = Math.max(jitter, ...off.map((v, x) => Math.abs(v - last[x]!)));
      last = off;
    }
    rows.push({ fov, worstPx: worst, changeOfErrorPerStepPx: jitter });
  }
  pass.destroy(); device.destroy();
  return rows;
}

/**
 * From 1 cm above the ground of a turning planet to 100,000 km and back to the same place, a mark on the ground in the
 * picture all the way. In every frame, in pixels of a picture 1890 high: where the shader draws the mark, and where it reads
 * the ground under a pixel, against double precision; how far that error jumps from one frame to the next.
 */
export async function compareFlight(legs = 900, periodS = 3600, fps = 60) {
  const device = await (await navigator.gpu.requestAdapter())!.requestDevice(), errors: string[] = [];
  device.addEventListener('uncapturederror', e => errors.push((e as GPUUncapturedErrorEvent).error.message));
  const scene = plainSuns(), world = sphere(scene, 'world'), R = world.radiusM, k = MILKY_WAY_KPC_PER_UNIT, N = 32, id = `${scene.frame.id}/world`;
  world.spin = { pole: [0, 0.4, 0.917], periodS };
  const up = unit([0.6, -0.7, 0.39]), mark = up.map(x => x * R) as V3, path = flight(scene, k, up, legs, fps), planned = path.planned;
  const pass = new BodyPass(device);
  pass.scene = scene;
  pass.size(N, N);
  const probe = device.createShaderModule({ code: `${resolveWgslModule('kinds/planet/land/shaders/ground.wgsl', { 'kinds/planet/land/shaders/ground.wgsl': groundWgsl })}
struct Ask { ground: Ground, mark: vec3f, focal: f32 }
@group(0) @binding(0) var<uniform> ask: Ask;
@group(0) @binding(1) var dist: texture_2d<f32>;
@group(0) @binding(2) var<storage, read_write> found: array<vec4f>;
@compute @workgroup_size(1) fn main() {
  let v = ground_to_eye(ask.ground, ask.mark);
  found[0] = vec4f(-v.xy / v.z * ask.focal, v.z, 0.0);
  for (var y = 0; y < ${N}; y++) { for (var x = 0; x < ${N}; x++) {
    let d = normalize(vec3f((vec2f(vec2i(x, y)) + 0.5 - ${N / 2}.0) / ask.focal, -1.0));
    let km = textureLoad(dist, vec2i(x, y), 0).x;
    found[1 + y * ${N} + x] = vec4f(eye_to_ground(ask.ground, d * km * 1e3), km);
  } }
}` });
  const pipe = device.createComputePipeline({ layout: 'auto', compute: { module: probe, entryPoint: 'main' } });
  const size = (1 + N * N) * 16, ask = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const found = device.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }), back = device.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const cam = Object.assign(defaultCamera(N, N), { mode: 'fly', fovYDeg: 2 * Math.atan(N / 1890 * Math.tan(Math.PI / 6)) * 180 / Math.PI }) as CameraState;
  const rows: { i: number; h: number; drawn: number; read: number; frame: string; origin: string; dx: number; dy: number; off: number }[] = [];
  for (let i = 0; i <= 2 * legs; i++) {
    path.fly(cam, i);
    const frames = path.frames(), G = path.ground(), eye = convert(cameraPlace(cam, frames), G).offset, focal = cameraFocalPx(cam);
    // Look beside the mark, by an angle that drifts: it crosses pixels.
    const to = unit(mark.map((x, j) => x - eye[j]!) as V3), side = unit(cross(to, up)), a = 6 / focal * Math.sin(i / 37);
    const fore = unit(to.map((x, j) => x + a * side[j]!) as V3), top = cross(side, fore), axes = [cross(fore, top), top, fore.map(x => -x) as V3];
    turn(cam, axes, G, frames);
    pass.write(cam, frames, 1, 1, { channels: [0.63, 0.53, 0.45].map(x => [[x, 1]]), z: 0 });
    const g = groundView(cam, frames, id), data = new Float32Array(16);
    data.set(g.view); data.set([...mark.map((x, j) => x - g.origin[j]!), focal], 12);
    device.queue.writeBuffer(ask, 0, data);
    const enc = device.createCommandEncoder();
    pass.encode(enc);
    const p = enc.beginComputePass();
    p.setPipeline(pipe);
    p.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ask } }, { binding: 1, resource: pass.dist.createView() }, { binding: 2, resource: { buffer: found } }] }));
    p.dispatchWorkgroups(1);
    p.end();
    enc.copyBufferToBuffer(found, 0, back, 0, size);
    device.queue.submit([enc.finish()]);
    await back.mapAsync(GPUMapMode.READ);
    const got = new Float32Array(back.getMappedRange().slice(0));
    back.unmap();
    const V = viewAxes(cam, frames, G), seen = (q: V3) => { const v = V.map(r => r.reduce((s, x, j) => s + x * (q[j]! - eye[j]!), 0)); return [-v[0]! / v[2]! * focal, -v[1]! / v[2]! * focal]; };
    const want = seen(mark), dx = got[0]! - want[0]!, dy = got[1]! - want[1]!;
    let read = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const o = 4 + 4 * (y * N + x);
      if (!(got[o + 3]! > 0)) continue;
      // The place read, put on the ball in double precision, against the pixel that asked.
      const q = unit(g.origin.map((v, j) => v + got[o + j]!) as V3).map(v => v * R) as V3, s = seen(q);
      read = Math.max(read, Math.hypot(s[0]! - (x + .5 - N / 2), s[1]! - (y + .5 - N / 2)));
    }
    rows.push({ i, h: Math.hypot(...eye) - R, drawn: Math.hypot(dx, dy), read, frame: cameraPlace(cam, frames).frame.id, origin: g.origin.join(), dx, dy,
      off: Math.hypot(...eye.map((x, j) => x - planned(i)[j]!)) / Math.hypot(...eye.map((x, j) => x - mark[j]!)) * focal });
  }
  const end = convert(cameraPlace(cam, path.frames()), path.ground()).offset;
  pass.destroy(); device.destroy();
  const decades = Array.from({ length: 10 }, (_, d) => rows.filter(r => Math.min(9, Math.max(0, Math.floor(Math.log10(r.h) + 2 + 1e-9))) === d)).map((r, d) => ({ from: `1e${d - 2} m`, frames: r.length,
    drawnPx: Math.max(...r.map(x => x.drawn)), readPx: Math.max(...r.map(x => x.read)) }));
  const step = (a: typeof rows[0], b: typeof rows[0]) => Math.hypot(a.dx - b.dx, a.dy - b.dy), pair = rows.slice(1).map((r, i) => ({ r, was: rows[i]!, jump: step(r, rows[i]!) }));
  const most = (x: typeof pair) => ({ times: x.length, largestJumpPx: Math.max(0, ...x.map(y => y.jump)) });
  return { decades, everyStep: most(pair), originChanges: most(pair.filter(x => x.r.origin !== x.was.origin)),
    frameChanges: { ...most(pair.filter(x => x.r.frame !== x.was.frame)), at: pair.filter(x => x.r.frame !== x.was.frame).map(x => `${x.was.frame} > ${x.r.frame} at ${(x.r.h / 1e3).toFixed(0)} km`) },
    // The flown place against the planned one, seen from the mark's distance.
    cameraOffPlanPx: Math.max(...rows.map(r => r.off)), returnedWithinM: Math.hypot(...end.map((x, j) => x - planned(0)[j]!)), errors };
}

/** The far wings of a bitten sun against the sum of the laws over its pixels, the light that remains, and how they come in as it brightens. */
export async function compareWings(instruments = ['human_eye', 'amateur_cmos', 'hst_acs', 'jwst_nircam'] as const, fov = 14, reach = 6) {
  const device = await (await navigator.gpu.requestAdapter())!.requestDevice(), errors: string[] = [], rows = [];
  device.addEventListener('uncapturederror', e => errors.push((e as GPUUncapturedErrorEvent).error.message));
  const w = 640, h = 480, S = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC, plane = w * h * 16;
  const scene = device.createBuffer({ size: plane, usage: S }), result = device.createBuffer({ size: plane, usage: S }), state = device.createBuffer({ size: 64, usage: S });
  const obs = device.createBuffer({ size: 1024, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const one = new Float32Array(256); one[28] = 1;
  device.queue.writeBuffer(obs, 0, one);
  device.queue.writeBuffer(state, 0, new Float32Array([1, 1, .1, 0, 0, 0, 1, 0]));
  const sun: [number, number][] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (Math.hypot(x - 300, y - 220) < 24 && Math.hypot(x - 284, y - 206) > 22) sun.push([x, y]);
  for (const id of instruments) {
    const pass = new TelescopeWings(device, w, h, w);
    pass.prepare(PHYSICAL_CAMERA_PRESETS[id], [.65, .55, .45], fov * 3600 / 3024, reach);
    const draw = async (level: number) => {
      const at = new Float32Array(w * h * 4);
      for (const [x, y] of sun) at.fill(level, 4 * (y * w + x), 4 * (y * w + x) + 3);
      device.queue.writeBuffer(scene, 0, at); device.queue.writeBuffer(result, 0, at);
      const back = device.createBuffer({ size: plane, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), enc = device.createCommandEncoder();
      pass.encode(enc, false, scene, result, state, obs);
      enc.copyBufferToBuffer(result, 0, back, 0, plane);
      device.queue.submit([enc.finish()]);
      await back.mapAsync(GPUMapMode.READ);
      const got = new Float32Array(back.getMappedRange()).slice();
      back.destroy();
      return got;
    };
    const level = 1e6, got = await draw(level), ratios: number[] = [];
    for (let y = 2; y < h; y += 12) for (let x = 2; x < w; x += 12) {
      const near = Math.min(...sun.map(([a, b]) => Math.max(Math.abs(a - x), Math.abs(b - y))));
      if (near < reach + 24) continue;
      ratios.push(got[4 * (y * w + x) + 1]! / sun.reduce((s, [a, b]) => s + level * wingAt(pass.laws, x - a, y - b, 1), 0));
    }
    ratios.sort((a, b) => a - b);
    // What the picture holds afterwards; the rest is outside it.
    let kept = 0, inside = 0;
    for (let i = 0; i < w * h; i++) kept += got[4 * i + 1]!;
    for (const [a, b] of sun) inside += got[4 * (b * w + a) + 1]!;
    // The source brightening through the threshold: the most the glare grows for each 5% more light.
    let last = 0, step = 0;
    const spot = 4 * (220 * w + 400) + 1, full = got[spot]! / level, levels: number[] = [];
    for (let l = .02 / Math.max(...pass.share) / 2; levels.length < 60; l *= 1.05) { const v = (await draw(l))[spot]! / full; step = Math.max(step, v - last); last = v; levels.push(v / l); }
    rows.push({ id, share: pass.share[1], ratio: [0, .05, .5, .95, 1].map(q => ratios[Math.floor(q * (ratios.length - 1))]), kept: kept / sun.length / level, inside: inside / sun.length / level,
      onset: [levels[0], levels[20], levels.at(-1)], largestStepOfWhite: step * full });
    pass.destroy();
  }
  device.destroy();
  return { rows, errors };
}

/** What the light meter takes for the photographic key in made-up pictures: shares of the frame by stops, one rule for all. */
export async function compareMeter() {
  const device = await (await navigator.gpu.requestAdapter())!.requestDevice(), errors: string[] = [], S = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
  device.addEventListener('uncapturederror', e => errors.push((e as GPUUncapturedErrorEvent).error.message));
  const code = resolveWgslModule('main', { main: autoExposure, 'engine/camera/shaders/light-reading.wgsl': lightReading, 'engine/camera/shaders/meter-bins.wgsl': meterBins, 'engine/volume/shaders/packed-light.wgsl': packedLight, 'engine/points/shaders/splat-types.wgsl': splatTypes, 'generated/shaders/abi.wgsl': abi, 'generated/shaders/constants.wgsl': constants });
  const pipe = device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code }), entryPoint: 'adapt_auto_exposure' } });
  const uniform = device.createBuffer({ size: 192, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }), bins = device.createBuffer({ size: 768, usage: S }), state = device.createBuffer({ size: 576, usage: S });
  const bind = device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: ([[1, uniform], [3, bins], [4, state]] as const).map(([binding, buffer]) => ({ binding, resource: { buffer } })) });
  // Bins of one stop: 1 is 2^-14 nMgy a square arcsecond.
  const key = async (parts: [stops: number, share: number][]) => {
    const u = new Float32Array(48), b = new Uint32Array(192);
    u.set([2, 0, .5, 1, 1, 1, 1200, 100, 1, .01, 0, 1e-12], 0); u.set([1, 1, 1, 0, 0, 0, 1, 64, 100, 102400], 20); u.set([0, .995, 2, 0], 36); u[47] = 1;
    for (const [at, share] of parts) { b[at + 15]! += share * 1e6; b[at + 79]! += share * 1e6; }
    device.queue.writeBuffer(uniform, 0, u); device.queue.writeBuffer(bins, 0, b);
    const back = device.createBuffer({ size: 64, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), enc = device.createCommandEncoder(), pass = enc.beginComputePass();
    pass.setPipeline(pipe); pass.setBindGroup(0, bind); pass.dispatchWorkgroups(1); pass.end();
    enc.copyBufferToBuffer(state, 0, back, 0, 64);
    device.queue.submit([enc.finish()]);
    await back.mapAsync(GPUMapMode.READ);
    return +(Math.log2(new Float32Array(back.getMappedRange())[2]! / 1.08e-4)).toFixed(2);
  };
  // A whole picture through the meter: a ball of 2^22 before a sky of 2, aimed at or not.
  const W = 640, H = 400, histogram = device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code }), entryPoint: 'build_lum_histogram' } });
  const picture = async (r: number, aimed: boolean) => {
    const u = new Float32Array(48), o = new Float32Array(80), light = new Float32Array(4 * W * H), b = (size: number, usage: number) => device.createBuffer({ size, usage });
    u.set([2, 0, .5, 1, 1, 1, 1200, 100, 1, .01, 0, 1e-12, ...meterSubject(aimed ? [{ at: [0, 0, -1000], radius: r }] : [], W, H, 1000)], 0); u.set([1, 1, 1, 0, 0, 0, 1, 64, 100, 102400], 20); u.set([.02, .995, 2, 4 * Math.ceil((W - 1) / 4) * Math.ceil((H - 1) / 4)], 36); u.set([.2126, .7152, .0722, 1], 44);
    o.set([W, H], 24); o[28] = 1; o.set([1, 1, 1], 44);
    // Half of the ball is dark ground.
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) light.fill(Math.hypot(x + .5 - W / 2, y + .5 - H / 2) < r ? x > W / 2 ? 2 ** 22 : 2 ** 12 : 2, 4 * (y * W + x), 4 * (y * W + x) + 3);
    const flux = b(light.byteLength, S), obs = b(320, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST), back = b(64, GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ);
    device.queue.writeBuffer(uniform, 0, u); device.queue.writeBuffer(obs, 0, o); device.queue.writeBuffer(flux, 0, light); device.queue.writeBuffer(bins, 0, new Uint32Array(192));
    const enc = device.createCommandEncoder(), pass = enc.beginComputePass();
    pass.setPipeline(histogram); pass.setBindGroup(0, device.createBindGroup({ layout: histogram.getBindGroupLayout(0), entries: [obs, uniform, flux, bins].map((buffer, binding) => ({ binding, resource: { buffer } })) }));
    pass.dispatchWorkgroups(Math.ceil(W / 64), Math.ceil(H / 64)); pass.setPipeline(pipe); pass.setBindGroup(0, bind); pass.dispatchWorkgroups(1); pass.end();
    enc.copyBufferToBuffer(state, 0, back, 0, 64); device.queue.submit([enc.finish()]); await back.mapAsync(GPUMapMode.READ);
    const v = new Float32Array(back.getMappedRange());
    return [+Math.log2(v[2]! / 1.08e-4).toFixed(2), +Math.log2(v[6]!).toFixed(2), +Math.log2(v[5]!).toFixed(2)];
  };
  const spread = (from: number, to: number, share: number) => Array.from({ length: to - from + 1 }, (_, n) => [from + n, share / (to - from + 1)] as [number, number]);
  const aimed: Record<number, number[]> = {};
  for (const r of [3, 6, 12, 40, 120]) aimed[r] = await picture(r, true);
  const out = {
    // The planet is at 21 to 23 stops, sky at 0 to 3.
    planetOnBlack: await key([...spread(0, 3, .87), ...spread(21, 23, .13)]), planetSmall: await key([...spread(0, 3, .98), ...spread(21, 23, .02)]),
    // A galaxy at -2 to 8 stops, with stars up to 30 on a hundredth of the picture.
    galaxy: await key(spread(-2, 8, 1)), galaxyWithStars: await key([...spread(-2, 8, .99), ...spread(12, 30, .01)]),
    // Ground at 19 to 23 stops, a sun at 41 on a thousandth and on a fiftieth.
    ground: await key(spread(19, 23, 1)), groundWithSun: await key([...spread(19, 23, .999), [41, .001]]), groundWithWideSun: await key([...spread(19, 23, .98), [41, .02]]),
    // Night: the Milky Way at 1 to 4 over ground of a fifth's albedo that it lights, at -3 to 0.
    skyAlone: await key(spread(1, 4, 1)), skyOverGround: await key([...spread(1, 4, .6), ...spread(-3, 0, .4)]),
    // Key, white and black of a half-lit ball at 22 before a sky at 1, by its radius in pixels.
    aimedAt: aimed, notAimedAt: await picture(12, false), errors,
  };
  device.destroy();
  return out;
}

/** Exposure and display levels on their way from one light to another 20 stops brighter: never more than the pace allows, on without a new reading, and exact arrival. */
export async function compareFollow() {
  const device = await (await navigator.gpu.requestAdapter())!.requestDevice(), errors: string[] = [], S = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
  device.addEventListener('uncapturederror', e => errors.push((e as GPUUncapturedErrorEvent).error.message));
  const code = resolveWgslModule('main', { main: autoExposure, 'engine/camera/shaders/light-reading.wgsl': lightReading, 'engine/camera/shaders/meter-bins.wgsl': meterBins, 'engine/volume/shaders/packed-light.wgsl': packedLight, 'engine/points/shaders/splat-types.wgsl': splatTypes, 'generated/shaders/abi.wgsl': abi, 'generated/shaders/constants.wgsl': constants });
  const pipe = device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code }), entryPoint: 'adapt_auto_exposure' } });
  const uniform = device.createBuffer({ size: 192, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }), bins = device.createBuffer({ size: 768, usage: S }), state = device.createBuffer({ size: 576, usage: S });
  const bind = device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: ([[1, uniform], [3, bins], [4, state]] as const).map(([binding, buffer]) => ({ binding, resource: { buffer } })) });
  const step = async (counts: Record<number, number>, share: number) => {
    const u = new Float32Array(48);
    u.set([2, 0, .5, 1, share, 1, 1200, 100, 1, .01, 0, 1e-12], 0); u.set([1, 1, 1, 0, 0, 0, 1, 64, 100, 102400], 20); u.set([0, .995, 2, 0], 36); u[47] = 1;
    device.queue.writeBuffer(uniform, 0, u);
    const b = new Uint32Array(192);
    for (const [bin, n] of Object.entries(counts)) { b[+bin] = n; b[64 + +bin] = n; }
    device.queue.writeBuffer(bins, 0, b);
    const back = device.createBuffer({ size: 64, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), enc = device.createCommandEncoder(), pass = enc.beginComputePass();
    pass.setPipeline(pipe); pass.setBindGroup(0, bind); pass.dispatchWorkgroups(1); pass.end();
    enc.copyBufferToBuffer(state, 0, back, 0, 64);
    device.queue.submit([enc.finish()]);
    await back.mapAsync(GPUMapMode.READ);
    return [...new Float32Array(back.getMappedRange())];
  };
  const stops = (a: number, b: number) => Math.log2(a / b), level = (v: number[]) => v[0]! * v[3]! / v[1]! ** 2;
  // A tenth of the picture turns from sky into a lit planet, 23 bins of one stop above it.
  const sky = { 20: 1e6 }, both = { 20: 9e5, 43: 1e5 }, share = 1 - Math.exp(-1 / 30 / .45), rows: number[][] = [];
  // The picture's mean by the shader's plain curves, seen under each state.
  const mean = (v: number[], white: boolean) => 255 * Object.entries(both).reduce((m, [bin, n]) => {
    const x = 2 ** (-14 + +bin - .5) / (white ? v[6]! : v[2]! / 1.08e-4), k = Math.max(v[7]!, 1);
    return m + n / 1e6 * (white ? Math.min(Math.asinh(k * x) / Math.asinh(k), 1) : (1 - Math.exp(-1.5 * .09 * x)) ** (1 / 2.2));
  }, 0);
  // One and a half seconds on, in pictures of a 30th and a 60th.
  const after = async (fps: number) => { await step(sky, 1); let v: number[] = []; for (let n = 0; n < fps * 1.5; n++) v = await step(n ? {} : both, 1 - Math.exp(-1 / fps / .45)); return stops(level(v), level(await step(sky, 1))); };
  const rates = [await after(30), await after(60)];
  const a = await step(sky, 1);
  let was = a, largest = [0, 0], frames = 0, left = 0;
  for (; frames < 400; frames++) {
    const v = await step(frames ? {} : both, share);
    largest = largest.map((m, q) => Math.max(m, Math.abs(mean(v, q === 1) - mean(was, q === 1))));
    was = v; left = Math.max(Math.abs(stops(level(v), level(v.slice(8)))), Math.abs(stops(v[6]!, v[14]!)));
    if (frames % 15 === 0) rows.push([frames, stops(level(v), level(a)), stops(v[6]!, a[6]!)]);
    if (left < .05) break;
  }
  const d = await step({}, 1);
  device.destroy();
  return { arrivesAtOnce: a.slice(0, 8).every((x, i) => x === a[8 + i]), exposureStops: stops(level(d), level(a)), whiteStops: stops(d[6]!, a[6]!), largestLevels: largest, frames, left, arrivesExactly: d.slice(0, 8).every((x, i) => x === d[8 + i]), rows, stopsAt30And60: rates, errors };
}
