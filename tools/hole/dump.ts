/** What the engine's own layer sends to the graphics card for one picture of a hole, for draw.py: dump.mjs OUT WIDTH ABOVE DISTANCE FOV_HIGH [none|band|net]: the last is a stand-in sky behind it. AROUND=90 looks from the side of the study's pictures. DISC=opaque or thick shows the study's other discs. Run in the folder of the repository. */
import fs from 'node:fs';
import { defaultCamera, type CameraState } from '../../src/core/camera';
import { MILKY_WAY_KPC_PER_UNIT as K } from '../../src/makers/galaxy/milky-way';
import { bodyFrame } from '../../src/engine/body/frame';
import type { Bands } from '../../src/core/bands';
import { discOf, gravityM, makeTables, useCore } from '../../src/kinds/black-hole/index';
import { DISCS, type DiscState } from '../../src/universe/systems/hole';
import { CELLS, fillCode, HoleLayer, marchCode, SLICES } from '../../src/kinds/black-hole/layer';
import { planckRows } from '../../src/engine/light/lens/planck-rows';
import lookWgsl from '../../src/kinds/black-hole/shaders/look.wgsl?raw';
import type { V3 } from '../../src/core/sunlight';
import { fedHole, systemFrames } from '../../src/engine/body/scene';
import { flightFrames } from '../../src/universe/scene-frames';
import { skyStandIn } from '../../tests/unit/engine/sky-stand-in';
import { place } from '../../tests/body/poses';

const [out, width, above, far, fov, behind = 'none'] = process.argv.slice(2) as [string, string, string, string, string, string?], w = +width, h = Math.round(w * .5625), a = +above * Math.PI / 180; fs.mkdirSync(out, { recursive: true });
class Buffer_ { data: Uint8Array; constructor(readonly label: string, size: number) { this.data = new Uint8Array(size); } destroy() {} }
Object.assign(globalThis, { GPUBuffer: Buffer_, GPUBufferUsage: {}, GPUTextureUsage: {} });
const thing = (label: string) => ({ label, createView: () => ({ label }), destroy() {}, getBindGroupLayout: () => ({}) }), sent: { label: string; bound: Record<number, Buffer_ | { label: string }>; groups: number[] }[] = [];
const device = { limits: {}, queue: { writeBuffer(b: Buffer_, at: number, d: ArrayBufferView) { b.data.set(new Uint8Array(d.buffer, d.byteOffset, d.byteLength), at); } }, createBuffer: (d: { label?: string; size: number }) => new Buffer_(d.label ?? '', d.size), createTexture: (d: { label: string }) => thing(d.label), createSampler: () => thing('sampler'), createShaderModule: () => ({ getCompilationInfo: async () => ({ messages: [] }) }),
  createComputePipelineAsync: async (d: { label: string }) => thing(d.label), createBindGroup: (d: { entries: { binding: number; resource: { buffer?: Buffer_ } }[] }) => Object.fromEntries(d.entries.map(e => [e.binding, e.resource.buffer ?? e.resource])) } as unknown as GPUDevice;
const enc = { beginComputePass({ label }: { label: string }) { let bound = {}; return { setPipeline() {}, setBindGroup(_: number, b: object) { bound = b; }, dispatchWorkgroups(...groups: number[]) { sent.push({ label, bound, groups }); }, end() {} }; }, copyBufferToTexture() {} } as unknown as GPUCommandEncoder;

const state = (process.env.DISC ?? 'thin') as DiscState, s = fedHole(DISCS[state].massSun, DISCS[state].eddington), hole = s.spheres[0]!.hole!; hole.disc = discOf(state, DISCS[state].massSun, DISCS[state].eddington, 1);
const rg = gravityM(hole.disc.massSun), round = +(process.env.AROUND ?? 0) * Math.PI / 180, /* the disc's y axis is the scene's, turned over (scene.ts, fedHole) */ to: V3 = [Math.cos(a) * Math.cos(round), -Math.cos(a) * Math.sin(round), Math.sin(a)], bands: Bands = { channels: [[[.62, 1]], [[.54, 1]], [[.45, 1]]], z: 0 }, wasm = fs.readFileSync('src/kinds/black-hole/hole-disc.wasm');
useCore(wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) as ArrayBuffer);
// A moment some turns after the clock's zero, as in look.ts.
const own = await makeTables(hole.disc); s.time = BigInt(Math.round(1e5 * own.unitS)) << 32n;
const camera = Object.assign(defaultCamera(w, h), place(s, K, to.map(x => x * +far * rg) as V3, to.map(x => -x) as V3, [0, 0, 1], +fov)) as CameraState, f = bodyFrame(s, camera, flightFrames(K, systemFrames(s)), bands), layer = new HoleLayer(device, () => {});
// Of the sky: a net or not, its light at the brightest over that of a 6500 K surface times 1e-6, its tilt.
const skyView = new Buffer_('stand-in sky', 16); skyView.data.set(new Uint8Array(new Float32Array([+(behind === 'net'), +(process.env.SKY ?? 3e-5) * Math.exp(planckRows(bands)[4 * 456 + 1]!), .35, 0]).buffer));
if (behind !== 'none') layer.sky = { code: skyStandIn, bindings: () => [{ buffer: skyView as unknown as GPUBuffer }, thing('a') as never, thing('b') as never, { buffer: skyView as unknown as GPUBuffer }, { buffer: skyView as unknown as GPUBuffer }], stamp: () => 0, ask: (_, d) => { if (d.some(v => Math.abs(Math.hypot(...v) - 1) > 1e-3)) throw new Error('A direction asked for has not length 1'); } };
layer.write(f, bands, s); for (let i = 0; i < 400 && layer.waits; i++) { await new Promise(r => setTimeout(r, 25)); layer.write(f, bands, s); layer.encode(enc); }
const fills = sent.filter(x => x.label === 'hole gas'), last = sent.at(-1)!.label, strips = sent.filter(x => x.label === last && last.startsWith('hole march')), one = strips[0]!.bound, save = (n: string, ...b: Uint8Array[]) => fs.writeFileSync(`${out}/${n}.bin`, Buffer.concat(b));
if (!strips.length) throw new Error('The layer marched nothing');
const bytes = (b: unknown) => (b as Buffer_).data;
save('rows', bytes(one[0])); save('table', bytes(one[4])); save('swept', bytes(one[5])); save('ages', bytes(one[11])); save('fills', ...fills.map(x => bytes(x.bound[8]))); save('strips', ...strips.map(x => bytes(x.bound[6]))); save('head', bytes((layer.entries()[0]!.resource as unknown as { buffer: Buffer_ }).buffer));
if (behind !== 'none') { save('bent', bytes(one[13])); save('sky', bytes(one[14])); }
// The colours an eye sees, linear on a screen, in place of three bands: the same light but for a factor a channel, which draw.py takes off again.
const eye = own.bands(null), three = planckRows(bands), row = Math.round(Math.log(6500 / 300) / Math.log(1e6) * 2047), off = [0, 1, 2].map(c => three[4 * row + c]! - eye[4 * row + c]!); for (let i = 0; i < 2048; i++) for (let c = 0; c < 3; c++) eye[4 * i + c]! += off[c]!;
save('heats', new Uint8Array(eye.buffer, eye.byteOffset, eye.byteLength));
// Lengths of arrays by name: on the processor an array does not know its own.
const plain = (t: string) => t.replace(/arrayLength\(&planck_rows\)/g, '2048u').replace(/arrayLength\(&slice_age\)/g, `${SLICES}u`);
fs.writeFileSync(`${out}/fill.wgsl`, plain(fillCode())); fs.writeFileSync(`${out}/march.wgsl`, plain(marchCode(behind === 'none' ? '' : skyStandIn)).replace(/\bseen\b/g, 'out_seen')); fs.writeFileSync(`${out}/look.wgsl`, lookWgsl.replace(/\bhole_seen\b/g, 'out_seen').replace(/texture_2d<u32>/g, 'texture_storage_2d<rgba32uint, write>'));
fs.writeFileSync(`${out}/dump.json`, JSON.stringify({ width: w, height: h, cells: CELLS, slices: SLICES, fills: fills.length, strips: strips.length, sky: behind !== 'none', groups: strips.map(x => x.groups), off }));
