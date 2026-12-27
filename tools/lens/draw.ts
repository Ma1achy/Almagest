/** In the page of tools/lens/draw.mjs: the engine's own layer of bent and moving skies (src/engine/light/lens/view/index.ts) on a real device, before a stand-in sky, read back as light. */
import { bentScene, LENS_PLACES } from '../../src/engine/light/lens/view/places';
import { BentLayer, type SkyStars } from '../../src/engine/light/lens/view';
import { slideOf } from '../../src/engine/light/lens/view/slide';
import { fedHole } from '../../src/engine/worlds/scene';
import type { BodyFrame } from '../../src/engine/worlds/frame';
import { makeDefaultObs } from '../../src/session/defaults';
import { channelBands } from '../../src/makers/galaxy/spectrum/spectra';
import { skyStandIn } from '../../tests/unit/engine/sky-stand-in';
import { CELLS } from '../../src/engine/light/lens/sky/points';
import type { Bent } from '../../src/engine/light/lens/view/scene';

type V3 = [number, number, number];
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!, unit = (a: number[]) => a.map(x => x / Math.hypot(...a)), cross = (a: number[], b: number[]) => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
/** Chance stars round the eye, for the stand-in sky. */
function someStars(n: number, light: number) {
  let k = 7; const r = () => (k = k * 48271 % 2147483647) / 2147483647, list = Array.from({ length: n }, () => { const z = 2 * r() - 1, a = 2 * Math.PI * r(), s = Math.sqrt(1 - z * z), d = [s * Math.cos(a), s * Math.sin(a), z], f = light * Math.min((1 - r()) ** -.85, 400), c = r(); return { c: Math.min(Math.floor((1 - z) / 2 * CELLS[1]), CELLS[1] - 1) * CELLS[0] + Math.min(Math.floor((Math.atan2(d[1]!, d[0]!) / (2 * Math.PI) + .5) * CELLS[0]), CELLS[0] - 1), v: [...d, 1, f * (.6 + .8 * c), f, f * (1.4 - .8 * c), 0] }; }).sort((a, b) => a.c - b.c);
  const cells = new Uint32Array(CELLS[0] * CELLS[1] + 1), stars = new Float32Array(8 * n); list.forEach((x, i) => { cells[x.c + 1]!++; stars.set(x.v, 8 * i); }); for (let i = 0; i < cells.length - 1; i++) cells[i + 1]! += cells[i]!; return { cells, stars, count: n };
}
let device: GPUDevice | undefined; const said: string[] = [];
export async function draw(id: string, width: number, height: number, change: object = {}, net = 0) {
  device ??= await (await navigator.gpu.requestAdapter())!.requestDevice(); device.onuncapturederror = e => said.push(e.error.message); said.length = 0;
  const obs = makeDefaultObs(), bands = { channels: channelBands(obs), z: 0 }, place = LENS_PLACES.find(p => p.id === id); if (!place) throw Error(`no scene ${id}`);
  const scene = bentScene(fedHole(), { ...place.bent, ...change } as Bent, 0n), { eye, fwd, up, fov } = scene.look!, back = unit(fwd.map(x => -x)), /* The scene's axes are left-handed as one sees them. */ right = unit(cross(back, up)), down = cross(back, right), view = (v: readonly number[]) => [dot(right, v), dot(down, v), dot(back, v)] as V3;
  const f = { order: scene.spheres, eyeKm: scene.spheres.map(s => view(s.position.map((x, i) => (x - eye[i]!) / 1e3))), width, height, focal: height / 2 / Math.tan(fov * Math.PI / 360), view } as unknown as BodyFrame;
  const U = GPUBufferUsage, bright = 5e11, u = device.createBuffer({ size: 16, usage: U.UNIFORM | U.COPY_DST }); device.queue.writeBuffer(u, 0, Float32Array.of(net, bright, .3, 0)); const tex = () => device!.createTexture({ size: [1, 1, 1], format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING }).createView({ dimension: '2d-array' }), some = device.createBuffer({ size: 16, usage: U.STORAGE });
  // The stand-in uses one of its five bindings; a pipeline takes only those that are used.
  const code = skyStandIn.replace('  let n = normalize(d);', '  if (f32(fs_map[0].x) + fs_eye[0].x + textureLoad(fs_light, vec2i(0), 0, 0).x + textureLoad(fs_dist, vec2i(0), 0, 0).x > 1e30) { return FarLight(vec3f(0.0), vec3f(1.0), true); }\n  let n = normalize(d);');
  const sky = { code, bindings: () => [{ buffer: u }, tex(), tex(), { buffer: some }, { buffer: some }], stamp: () => 1, ask: () => {} }, layer = new BentLayer(device, () => {}), stars: SkyStars = { key: 'k', stars: () => someStars(20000, bright * 2e-7), slide: () => slideOf(obs) }; layer.sky = sky; layer.stars = stars;
  const t0 = performance.now(); layer.write(f, bands, scene); while (layer.waits) { await new Promise(r => setTimeout(r, 30)); layer.write(f, bands, scene); } layer.write(f, bands, scene);
  const enc = device.createCommandEncoder(); layer.encode(enc);
  const seen = (layer as unknown as { seen: GPUTexture }).seen, row = Math.ceil(16 * width / 256) * 256, back2 = device.createBuffer({ size: row * height, usage: U.COPY_DST | U.MAP_READ }), pass = device.createShaderModule({ code: '@group(0) @binding(0) var t: texture_2d<u32>; @group(0) @binding(1) var<storage, read_write> o: array<vec4f>; @compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) i: vec3u) { let s = textureDimensions(t); if (i.x < s.x && i.y < s.y) { o[i.y * s.x + i.x] = bitcast<vec4f>(textureLoad(t, i.xy, 0)); } }' });
  const pipe = device.createComputePipeline({ layout: 'auto', compute: { module: pass } }), out = device.createBuffer({ size: 16 * width * height, usage: U.STORAGE | U.COPY_SRC }), c = enc.beginComputePass(); c.setPipeline(pipe); c.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: seen.createView() }, { binding: 1, resource: { buffer: out } }] })); c.dispatchWorkgroups(Math.ceil(width / 8), Math.ceil(height / 8)); c.end();
  const read = device.createBuffer({ size: 16 * width * height, usage: U.COPY_DST | U.MAP_READ }); enc.copyBufferToBuffer(out, 0, read, 0, 16 * width * height); device.queue.submit([enc.finish()]); await read.mapAsync(GPUMapMode.READ); const v = new Float32Array(read.getMappedRange().slice(0)); back2.destroy(); layer.destroy();
  // The study's own tone: a curve on luminance with the hue kept.
  const lum = Array.from({ length: width * height }, (_, i) => .3 * v[4 * i]! + .55 * v[4 * i + 1]! + .15 * v[4 * i + 2]!), sorted = [...lum].filter(x => x > 0).sort((a, b) => a - b), k = 1 / (sorted[Math.floor(sorted.length * .97)] ?? 1), px = new Uint8ClampedArray(4 * width * height);
  for (let i = 0; i < lum.length; i++) { const Y = Math.max(lum[i]! * k, 1e-9), q = Y * (1 + Y / 16) / (1 + Y) / Y * k * 1.6; for (let j = 0; j < 3; j++) { const x = Math.min(v[4 * i + j]! * q, 1); px[4 * i + j] = 255 * (x < .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055); } px[4 * i + 3] = 255; }
  const canvas = new OffscreenCanvas(width, height); canvas.getContext('2d')!.putImageData(new ImageData(px, width, height), 0, 0); const blob = new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer()); let s = ''; for (const b of blob) s += String.fromCharCode(b);
  return { png: btoa(s), ms: Math.round(performance.now() - t0), said: [...said], bad: v.some(x => !Number.isFinite(x)), dark: lum.filter(x => x === 0).length / lum.length };
}
