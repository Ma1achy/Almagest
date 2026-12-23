/** The shader's own light_at and trace on a device, against the CPU's. Imported by a page served by vite (tools/body/check.mjs). */
import { bodyFrame, lightAtPoint } from '../../src/photometric/body/frame';
import { bodyTraceCode } from '../../src/photometric/body/pass';
import { systemFrames, twoSuns, type BodyScene } from '../../src/photometric/body/scene';
import type { V3 } from '../../src/photometric/body/light';
import { defaultCamera } from '../../src/rosse-core/camera';
import { MILKY_WAY_KPC_PER_UNIT } from '../../src/photometric/milky-way';
import { unpackLight } from '../../src/photometric/gpu/packed-light';
import { BodyPass } from '../../src/photometric/body/pass';
import { cameraFocalPx, cameraPlace, flyBy, mat3ToQuat, ride, type CameraState } from '../../src/rosse-core/camera';
import { convert, convertVector } from '../../src/rosse-core/frames';
import { groundView } from '../../src/photometric/body/ground';
import { viewAxes } from '../../src/photometric/body/frame';
import { resolveWgslModule } from '../../src/photometric/gpu/wgsl-modules';
import groundWgsl from '../../src/shaders/photometric/body/ground.wgsl?raw';
import { flightFrames } from '../../src/photometric/scene/frames';
import { place, poses, sphere } from './poses';

/** Every sphere from everywhere, and closely where a source rises or a cover meets it. */
function points(scene: BodyScene, um: V3) {
  const cam = Object.assign(defaultCamera(1512, 945), poses(twoSuns(), MILKY_WAY_KPC_PER_UNIT).near);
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

/** Walking and turning at `height` m above the ground: the horizon in every column against double precision, pixels. */
export async function compareHorizon(height = 10, steps = 60) {
  const device = await (await navigator.gpu.requestAdapter())!.requestDevice(), scene = twoSuns(), k = MILKY_WAY_KPC_PER_UNIT, w = 64, h = 512;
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
  const scene = twoSuns(), world = sphere(scene, 'world'), R = world.radiusM, k = MILKY_WAY_KPC_PER_UNIT, N = 32, id = `${scene.frame.id}/world`;
  world.spin = { pole: [0, 0.4, 0.917], periodS };
  const now = (i: number) => { scene.timeS = i / fps; return flightFrames(k, systemFrames(scene)); };
  const unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
  const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const up = unit([0.6, -0.7, 0.39]), east = unit(cross([0, 0, 1], up)), mark = up.map(x => x * R) as V3;
  // Height by equal steps of its logarithm, slow at both ends; the camera hangs a little to the side of the mark.
  const height = (i: number) => { const u = 1 - Math.abs(i / legs - 1), s = u * u * (3 - 2 * u); return 10 ** (-2 + 10 * s); };
  const planned = (i: number): V3 => { const h = height(i), p = unit(up.map((x, j) => x + east[j]! * Math.min(h, R) / R) as V3); return p.map(x => x * (R + h)) as V3; };
  const pass = new BodyPass(device);
  pass.scene = scene;
  pass.size(N, N);
  const probe = device.createShaderModule({ code: `${resolveWgslModule('body/ground.wgsl', { 'body/ground.wgsl': groundWgsl })}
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
  let frames = now(0);
  const ground = () => frames.solid!.find(s => s.frame.id === id)!.ground;
  const cam = Object.assign(defaultCamera(N, N), place(scene, k, convert({ frame: ground(), cell: [0, 0, 0], offset: planned(0) }, scene.frame).offset, [1, 0, 0], [0, 0, 1], 2 * Math.atan(N / 1890 * Math.tan(Math.PI / 6)) * 180 / Math.PI)) as CameraState;
  // Start exactly: the pose above went through the system's metres.
  const start = { frame: ground(), cell: [0, 0, 0] as V3, offset: planned(0) };
  cam.flyPos = [...convert(start, frames.scene).offset] as V3;
  cam.place = { at: start, flyPos: [...cam.flyPos] };
  const rows: { i: number; h: number; drawn: number; read: number; frame: string; origin: string; dx: number; dy: number; off: number }[] = [];
  for (let i = 0; i <= 2 * legs; i++) {
    if (i) {
      // The camera is carried by the frame it is in, then flies the rest of the way to where it is wanted.
      const from = convert({ frame: ground(), cell: [0, 0, 0], offset: planned(i - 1) }, cameraPlace(cam, frames).frame).offset;
      const home = cameraPlace(cam, frames).frame.id;
      frames = now(i);
      ride(cam, frames);
      const f = cameraPlace(cam, frames).frame, to = convert({ frame: ground(), cell: [0, 0, 0], offset: planned(i) }, f).offset;
      if (f.id !== home) throw Error('riding changed the frame');
      flyBy(cam, convertVector(to.map((x, j) => x - from[j]!) as V3, f, frames.scene), frames);
    }
    const G = ground(), eye = convert(cameraPlace(cam, frames), G).offset, focal = cameraFocalPx(cam);
    // Look beside the mark, by an angle that drifts: it crosses pixels.
    const to = unit(mark.map((x, j) => x - eye[j]!) as V3), side = unit(cross(to, up)), a = 6 / focal * Math.sin(i / 37);
    const fore = unit(to.map((x, j) => x + a * side[j]!) as V3), top = cross(side, fore), axes = [cross(fore, top), top, fore.map(x => -x) as V3];
    cam.flyQuat = mat3ToQuat(axes.flatMap(v => { const w = convertVector(v, G, frames.scene); return w.map(x => x / Math.hypot(...w)); }));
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
  const end = convert(cameraPlace(cam, frames), ground()).offset;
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
