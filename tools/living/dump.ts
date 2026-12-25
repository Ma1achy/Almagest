/** What the engine's own cloud passes send to the graphics card for one view that stands, for march.py: dump.mjs OUT VIEW.json [grade]. A device that only writes down; the classes are the engine's. Run in the folder of the repository. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cameraFocalPx, cameraPlace } from '../../src/core/camera';
import { convert, convertVector, PC_PER_KM } from '../../src/core/frames';
import { MILKY_WAY_KPC_PER_UNIT as K } from '../../src/photometric/milky-way';
import { airTables } from '../../src/photometric/body/air';
import { viewAxes } from '../../src/photometric/body/frame';
import type { V3 } from '../../src/photometric/body/light';
import { COSTS, LivingClouds, cloudSources } from '../../src/photometric/body/living/clouds';
import { globeOf } from '../../src/photometric/body/living/relief';
import { cloudPages, type CloudJob } from '../../src/photometric/body/living/weather';
import { systemFrames } from '../../src/photometric/body/scene';
import { billowBlock } from '../../src/photometric/planet/data';
import { flightFrames } from '../../src/photometric/scene/frames';
import { seconds } from '../../src/universe/clock';
import { viewOf, type View } from '../../tests/living/alone';

const [out, file, grade = 'usual'] = process.argv.slice(2) as [string, string, string?]; mkdirSync(out, { recursive: true });
const view = JSON.parse(readFileSync(file, 'utf8')) as View & { width: number; height_px: number }, all = new Proxy({}, { get: () => 1 });
for (const k of ['GPUTextureUsage', 'GPUBufferUsage', 'GPUShaderStage']) (globalThis as Record<string, unknown>)[k] = all;
const wrote: { label: string; layer: number; level: number; size: number[]; data: Uint8Array }[] = [], frames: Uint8Array[] = [], bytes = (d: ArrayBufferView | ArrayBuffer) => new Uint8Array(ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) as ArrayBuffer : d.slice(0));
const made = (d: { label?: string; size?: number[] | number } = {}) => ({ ...d, width: Array.isArray(d.size) ? d.size[0] : 0, height: Array.isArray(d.size) ? d.size[1] : 0, createView: () => ({}), destroy() {} });
const device = new Proxy({ lost: new Promise(() => {}), createComputePipelineAsync: (d: object) => Promise.resolve(made(d)), queue: {
  writeTexture: (to: { texture: { label: string }; origin: number[]; mipLevel: number }, data: ArrayBufferView, _l: unknown, size: number[]) => { wrote.push({ label: to.texture.label, layer: to.origin[2]!, level: to.mipLevel, size, data: bytes(data) }); },
  writeBuffer: (b: { label: string }, _o: number, data: ArrayBuffer) => { if (b.label === 'planet') frames.push(bytes(data)); } } } as Record<string, unknown>, { get: (t, k) => k in t ? t[k as string] : typeof k === 'string' && k.startsWith('create') ? made : undefined }) as unknown as GPUDevice;

const { scene, camera } = viewOf(view, K, view.width, view.height_px), ball = scene.spheres.find(s => s.id === 'world')!, planet = ball.planet!, globe = globeOf(planet, ball.radiusM), flight = flightFrames(K, systemFrames(scene));
// As body/living/pass.ts hands them over.
const solid = flight.solid!.find(x => x.frame.id === `${scene.frame.id}/${ball.id}`)!.ground, k = solid.unitPc / PC_PER_KM, eye = convert(cameraPlace(camera, flight), solid).offset.map(x => x * k) as V3, far = Math.hypot(...eye), axes = viewAxes(camera, flight, solid), minus = (v: V3) => v.map(x => -x) as V3;
const to = convertVector(ball.position.map((x, i) => scene.spheres[0]!.position[i]! - x) as V3, scene.frame, solid), l = Math.hypot(...to), ground: V3 = [.1, .1, .1], bands = { channels: [.61, .547, .462].map(x => [[x, 1] as [number, number]]), z: 0 };
const tables = airTables(ball.air!, ball.radiusM, ball.gravity!, bands, ground, 1e7);
const store = { ask: (job: { pages?: CloudJob }) => Promise.resolve(job.pages ? { pages: cloudPages(planet, globe, ball.radiusM, job.pages) } : { lumps: billowBlock() }) };
const clouds = new LivingClouds(device, store as never, () => {}), pass = { setPipeline() {}, setBindGroup() {}, dispatchWorkgroups() {}, end() {} }, enc = { beginComputePass: () => pass } as unknown as GPUCommandEncoder;
const now = { at: eye.map(x => x / far) as V3, altKm: far - ball.radiusM / 1e3, right: axes[0]!, up: minus(axes[1]!), fwd: minus(axes[2]!), focalPx: cameraFocalPx(camera), width: camera.width, height: camera.height, sun: to.map(x => x / l) as V3, hours: seconds(scene.time) / 3600 };
for (let i = 0; i < 2000 && clouds.settling; i++) { if (clouds.update({ ...planet, clouds: grade as 'usual' }, globe, ball.radiusM, now, () => tables, 'air', ground)) clouds.encode(enc); await new Promise(r => setTimeout(r, 0)); }
if (clouds.settling) throw new Error('The clouds did not come to rest');
// From the frame on that gathers from nothing: what the picture is made of.
const stand = frames.slice(-(COSTS[grade as 'usual'].settle - 1));
const names: object[] = []; wrote.forEach((w, i) => { writeFileSync(`${out}/t${i}.bin`, w.data); names.push({ label: w.label, layer: w.layer, level: w.level, size: w.size, file: `t${i}.bin` }); });
for (const [n, c] of Object.entries(cloudSources())) if (c) writeFileSync(`${out}/${n}.wgsl`, c);
writeFileSync(`${out}/frames.bin`, Buffer.concat(stand)); writeFileSync(`${out}/dump.json`, JSON.stringify({ frames: stand.length, bytes: stand[0]!.length, textures: names, set: COSTS[grade as 'usual'].set }));
console.log(`${stand.length} frames, ${wrote.length} textures written`);
