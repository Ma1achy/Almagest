/** What the engine hands to the graphics card for an old view of a giant, for giant-proof.py: node giant-dump.mjs OUT VIEW WIDTH HEIGHT (esbuild first). A device that only writes down; layers, tables and shader are the engine's. Channels are X, Y and Z of sunlight, as the old makers count light. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { defaultCamera } from '../../src/core/camera';
import { MILKY_WAY_KPC_PER_UNIT as K } from '../../src/photometric/milky-way';
import { bodyFrame, type Bands } from '../../src/photometric/body/frame';
import { bodyTraceCode } from '../../src/photometric/body/pass';
import { livingPart } from '../../src/photometric/body/living/compose';
import { LivingStore, PLANET_BYTES } from '../../src/photometric/body/living/living';
import { radiance } from '../../src/photometric/body/planck';
import { RingLayer, ringPart } from '../../src/photometric/body/ring';
import { LAM } from '../../src/photometric/body/rings/systems';
import { systemFrames } from '../../src/photometric/body/scene';
import { LAYER_TEXELS } from '../../src/photometric/body/tables';
import { flightFrames } from '../../src/photometric/scene/frames';
import { oldScene } from '../../tests/giants/old-camera';
import XYZ from '../../tests/giants/xyz.json';

const [out, name, w, h] = process.argv.slice(2) as [string, string, string, string]; mkdirSync(out, { recursive: true });
const { scene, camera, au } = oldScene(name, Number(w), Number(h)), cam = Object.assign(defaultCamera(Number(w), Number(h)), camera), frames = flightFrames(K, systemFrames(scene));
const bands: Bands = { z: 0, channels: XYZ.map(row => row.map((m, l) => [LAM[l]!, m / radiance(5772, LAM[l]!, 0)] as [number, number])) }, white = XYZ.map(r => r.reduce((a, b) => a + b, 0));
const all = new Proxy({}, { get: () => 1 }); for (const k of ['GPUTextureUsage', 'GPUBufferUsage', 'GPUShaderStage']) (globalThis as Record<string, unknown>)[k] = all;
const buffers = new Map<string, Uint8Array>(), textures = new Map<string, { size: number[]; mips: Uint8Array[][] }>(), bytes = (d: ArrayBufferView | ArrayBuffer) => new Uint8Array(ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) as ArrayBuffer : d.slice(0));
const made = (d: { label?: string; size?: number[] | number } = {}) => ({ ...d, width: Array.isArray(d.size) ? d.size[0] : 0, height: Array.isArray(d.size) ? d.size[1] : 0, createView: () => ({}), destroy() {} });
const device = new Proxy({ queue: {
  writeTexture: (to: { texture: { label: string; size: number[] }; mipLevel?: number; origin?: number[] }, data: ArrayBufferView) => { const t = textures.get(to.texture.label) ?? { size: to.texture.size, mips: [] }; textures.set(to.texture.label, t); (t.mips[to.mipLevel ?? 0] ??= [])[to.origin?.[2] ?? 0] = bytes(data); },
  writeBuffer: (b: { label: string; size: number }, o: number, data: ArrayBuffer) => { const d = buffers.get(b.label) ?? new Uint8Array(b.size); buffers.set(b.label, d); d.set(bytes(data), o); } } } as Record<string, unknown>, { get: (t, k) => k in t ? t[k as string] : typeof k === 'string' && k.startsWith('create') ? made : undefined }) as unknown as GPUDevice;
const tables = new Float32Array(4 * LAYER_TEXELS * ringPart.tables!), room = { first: 0, fresh: false, put: (layer: number, d: Float32Array) => tables.set(d, 4 * LAYER_TEXELS * layer) };
const store = new LivingStore(device, () => {}), rings = new RingLayer(device), ringed = rings.wanted(scene), rest = () => new Promise(r => setTimeout(r, 50));
let f = bodyFrame(scene, cam, frames, bands);
for (let i = 0; i < 4000; i++) {
  f = bodyFrame(scene, cam, frames, bands); store.choose(f); store.write(scene, cam, frames, f, bands, false, null); if (ringed) rings.write(f, bands, scene, undefined, undefined, room);
  // The rings are made again when the planet's own light is known, and the planet's when the rings are: four looks with nothing on its way.
  if (!store.waiting && !(ringed && rings.waits)) { let still = 0; const was = [...buffers.values()].map(b => Buffer.from(b).toString('base64')).join(); await new Promise(r => setTimeout(r, 1500)); f = bodyFrame(scene, cam, frames, bands); store.write(scene, cam, frames, f, bands, false, null); if (ringed) rings.write(f, bands, scene, undefined, undefined, room); if ([...buffers.values()].map(b => Buffer.from(b).toString('base64')).join() === was) still++; if (still) break; }
  await rest();
}
if (store.waiting || ringed && rings.waits) throw new Error('Not all of it came');
const put = (n: string, d: ArrayBufferView) => writeFileSync(`${out}/${n}.bin`, bytes(d));
put('tables', tables); put('living', buffers.get('living')!); if (ringed) put('rings', buffers.get('rings')!); put('balls', f.balls); put('sources', f.sources); put('pairs', f.pairs); put('cover', f.cover);
const tex = (label: string) => { const t = textures.get(label)!; t.mips.forEach((m, l) => writeFileSync(`${out}/${label.replaceAll(' ', '-')}-${l}.bin`, Buffer.concat(m))); return { size: t.size, mips: t.mips.length }; };
const sun = f.order[f.sourceRow[0]!]!, flux = [0, 1, 2].map(c => f.sources[c]! / au ** 2 / Math.PI);
writeFileSync(`${out}/trace.wgsl`, bodyTraceCode(ringed ? [livingPart, ringPart] : [livingPart]));
writeFileSync(`${out}/dump.json`, JSON.stringify({ width: f.width, height: f.height, focal: f.focal, balls: f.order.length, sources: f.sourceRow.length, ringed, map: tex('weather of a giant'), light: tex('light of a giant'), ...textures.has('piece of a giant') ? { piece: tex('piece of a giant') } : {}, unit: flux.map((x, c) => x / white[c]!), living: PLANET_BYTES, sun: sun.id }));
console.log(name, 'written');
process.exit(0);
