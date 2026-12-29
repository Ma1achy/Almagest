/** The march inside a giant as the engine feeds it, on the processor: lays a place by the store itself on a card that only keeps what it is given, lets the shader's text (deep-proof.py built it) ask for its fine
 * blocks until none is missing, and writes the picture. node deep-proof.mjs OUT RUN WIDTH HEIGHT VIEW, with deep.wasm and sites/ beside it; VIEW: json {sun: [height, bearing], at: [x, y, z], yaw, pitch, fov}. */
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { DeepLayer } from '../../src/photometric/body/deep/pass';
import { gasRows } from '../../src/photometric/body/deep/store';
import { LEVELS, lightLayers } from '../../src/deep/core';

type Kept = { label: string; size: number[]; bytes: Uint8Array };
const [, , out, run, W, H, told] = process.argv as string[], view = JSON.parse(told!) as { sun: [number, number]; at: [number, number, number]; yaw: number; pitch: number; fov: number; place?: string }, w = Number(W), h = Number(H), kept = new Map<string, Kept>();
Object.assign(globalThis, { GPUTextureUsage: { TEXTURE_BINDING: 1, COPY_DST: 2, STORAGE_BINDING: 4 }, GPUBufferUsage: { STORAGE: 1, COPY_DST: 2, COPY_SRC: 4, MAP_READ: 8, UNIFORM: 16 } });
const PIXEL: Record<string, number> = { rgba8unorm: 4, rgba8snorm: 4, rg16float: 4, r16float: 2, rgba16float: 8 };
const device = { createBuffer: (d: { label: string; size: number }) => { const b = { label: d.label, size: d.size, bytes: new Uint8Array(d.size), destroy() {} }; kept.set(d.label, { label: d.label, size: [d.size], bytes: b.bytes }); return b; },
  createTexture: (d: { label: string; size: number[]; format: string }) => { const t = { label: d.label, size: d.size, px: PIXEL[d.format]!, bytes: new Uint8Array(d.size.reduce((a, x) => a * x, 1) * PIXEL[d.format]!), width: d.size[0], height: d.size[1], destroy() {}, createView() { return t; } }; kept.set(d.label, { label: d.label, size: d.size, bytes: t.bytes }); return t; },
  queue: { writeBuffer: (b: { bytes: Uint8Array }, at: number, d: ArrayBufferView & { BYTES_PER_ELEMENT?: number }, from = 0, n?: number) => { const e = d.BYTES_PER_ELEMENT ?? 1; b.bytes.set(new Uint8Array(d.buffer, d.byteOffset + from * e, n === undefined ? d.byteLength : n * e), at); },
    writeTexture: ({ texture: t, origin: o = [0, 0, 0] }: { texture: { size: number[]; px: number; bytes: Uint8Array }; origin?: number[] }, d: ArrayBufferView, { bytesPerRow, rowsPerImage }: { bytesPerRow: number; rowsPerImage?: number }, size: number[]) => { const s = new Uint8Array(d.buffer, d.byteOffset, d.byteLength), rows = rowsPerImage ?? size[1]!; for (let z = 0; z < (size[2] ?? 1); z++) for (let y = 0; y < size[1]!; y++) t.bytes.set(s.subarray((z * rows + y) * bytesPerRow, (z * rows + y) * bytesPerRow + size[0]! * t.px), (((z + o[2]!) * t.size[1]! + y + o[1]!) * t.size[0]! + o[0]!) * t.px); } } } as unknown as GPUDevice;
const rad = Math.PI / 180, sun = [Math.cos(view.sun[0] * rad) * Math.sin(view.sun[1] * rad), Math.cos(view.sun[0] * rad) * Math.cos(view.sun[1] * rad), Math.sin(view.sun[0] * rad)] as [number, number, number], start = Date.now(), say = (...x: unknown[]) => { console.log(((Date.now() - start) / 1000).toFixed(0).padStart(4), 's', ...x); };
const layer = new DeepLayer(device, () => {}), s = layer.store as unknown as Record<string, unknown> & typeof layer.store; s.open(view.place ?? 'wake', sun);
while (!s.ready && !s.failed) await new Promise(r => setTimeout(r, 200)); say('decks and light laid');
while (!s['closeReady'] && !s.failed) await new Promise(r => setTimeout(r, 200)); say('fine cells ready to be asked for');
// The old camera (scene.py, raw), on a round planet.
const head = s.head!, R = head.radiusKm, [x, y, z] = view.at, d = Math.hypot(x, y), a = d / R, k = d ? Math.sin(a) / d : 0, U = [x * k, y * k, Math.cos(a)], dot = (p: number[], q: number[]) => p.reduce((t, v, i) => t + v * q[i]!, 0), unit = (v: number[]) => v.map(q => q / Math.hypot(...v)), cross = (p: number[], q: number[]) => [p[1]! * q[2]! - p[2]! * q[1]!, p[2]! * q[0]! - p[0]! * q[2]!, p[0]! * q[1]! - p[1]! * q[0]!];
const E = unit([1 - U[0]! * U[0]!, -U[0]! * U[1]!, -U[0]! * U[2]!]), N = cross(U, E), ya = view.yaw * rad, pi = view.pitch * rad, f = [0, 1, 2].map(i => Math.cos(pi) * (Math.sin(ya) * E[i]! + Math.cos(ya) * N[i]!) + Math.sin(pi) * U[i]!), right = [0, 1, 2].map(i => Math.cos(ya) * E[i]! - Math.sin(ya) * N[i]!), up = cross(right, f), neg = (v: number[]) => v.map(q => -q); void dot;
const eye = [U[0]! * (R + z), U[1]! * (R + z), z - (R + z) * (U[0]! ** 2 + U[1]! ** 2) / (1 + U[2]!)] as [number, number, number]; s.eye = eye;
const inner = layer as unknown as { gas(h: unknown): void; fill(...x: unknown[]): void; now: Float32Array }; inner.gas(head); void gasRows; void lightLayers;
// The eight colours as they are: the picture's three bands are told outside.
const bands = { channels: [[[.64, 1]], [[.56, 1]], [[.48, 1]]], z: 0 }; inner.fill(head, eye, [right, neg(up), neg(f)], sun, { width: w, height: h, focal: w / 2 / Math.tan(view.fov / 2 * rad) }, bands, 9e-4, { temperatureK: 5772, radiusM: 6.957e8 }, 7.7857e11);
const put = (n: string, b: Uint8Array) => { writeFileSync(`${out}/${n}`, b); }, bytes = (n: string) => kept.get(n)!.bytes;
for (const [n, l] of [['gas', 'giant gas'], ['pages', 'giant pages'], ['beams', 'giant star light'], ['softs', 'giant later light'], ['flows', 'giant light streams'], ['lumps', 'giant lumps']] as const) put(n, bytes(l));
const sizes = Object.fromEntries([...kept].map(([n, q]) => [n, q.size])); writeFileSync(`${out}/sizes`, new Int32Array([...sizes['giant pages']!, ...sizes['giant star light']!]));
writeFileSync(`${out}/laid.json`, JSON.stringify({ light: s.light.map(q => ({ first: q.first, ...q.made, beam: 0, soft: 0, flow: 0 })) })); const three = 3;
for (let round = 0; round < 12; round++) {
  put('now', new Uint8Array(inner.now.buffer, 0, inner.now.byteLength)); put('blocks', new Uint8Array(s.words.buffer)); put('cells', bytes('giant cells')); for (const k of [0, 1, 2]) put(`near${k}`, bytes(`giant near light ${k}`));
  await Promise.all(Array.from({ length: three }, (_, i) => new Promise<void>((done, lost) => { spawn(run!, [out!, String(w), String(h), String(i), String(three)], { stdio: 'inherit' }).on('exit', c => { if (c) lost(Error(`run ${c}`)); else done(); }); })));
  const bits = new Uint32Array(Math.ceil(s.words.length / 32)); for (let i = 0; i < three; i++) { const q = readFileSync(`${out}/asked${i}`); new Uint32Array(q.buffer, q.byteOffset, bits.length).forEach((v, j) => { bits[j]! |= v; }); }
  const was = s.fineBlocks; s.told(bits); const wants = s['wants'] as Map<number, number>, asked = wants.size, dark = (s['dark'] as Map<number, number>).size; let q = 0; for (; s['busy'];) await new Promise(r => setTimeout(r, 20 + 0 * q++)); s.step(10); say(`round ${round}: ${asked} blocks of cloud and ${dark} of light were asked for, ${s.fineBlocks - was} hold cloud, ${s.fineBlocks} here, ${(s.fineBlocks * 2048 / 1e6).toFixed(1)} MB fine`); if (asked + dark < 40) break;
}
void execFileSync;
