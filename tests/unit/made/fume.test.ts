/** Fire and smoke in the shader (src/shaders/photometric/body/fume.wgsl) beside the maker's own numbers for the same rays (fume.old.txt, written by a program over src/made/core, fire.rs, 25 December 2026). */
import { readFileSync } from 'node:fs';
import { shaders } from '../engine/shaders';
import { expect, it } from 'vitest';
import { fumesNow } from '../../../src/engine/surface/fume';
import type { Seen } from '../../../src/engine/items';
import { FUME, FUME_AT } from '../../../src/photometric/body/fume';
import { able, runNative } from './native';

const BANDS = { channels: [[[0.61, 1]], [[0.55, 1]], [[0.465, 1]]] as [number, number][][], z: 0 };
const wgsl = readFileSync(new URL('../../../src/shaders/photometric/body/fume.wgsl', import.meta.url), 'utf8').split('fn fume_dice(')[0]!;
const code = `struct AirData { mist: vec4f, store: array<u32> }
@group(0) @binding(0) var<storage, read> air: AirData;
@group(0) @binding(1) var<storage, read> asked: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out: array<vec4f>;
${wgsl}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  var s: FumeSuns; s.count = 1u; s.ways[0] = asked[0].xyz; s.beams[0] = asked[1].xyz; s.sky = asked[2].xyz;
  let o = asked[3u + 2u * id.x].xyz; let d = asked[4u + 2u * id.x].xyz; let f = fume_at(0u); let a = 1.0 / 1500.0; var h: FumeHit;
  switch (f.sort) { case 4u: { h = fume_jet(f.data, o, d, 1e9, a, 0.5, s); } case 5u: { h = fume_smoke(f.data, o, d, 1e9, a, 0.5, s); } case 6u: { h = fume_entry(f.data, o, d, 1e9, a, 0.5); } default: { h = fume_torch(f.data, o, d, 1e9, 0.5); } }
  out[2u * id.x] = vec4f(h.light, h.near); out[2u * id.x + 1u] = vec4f(h.left, 0.0);
}`;
/** Smoke behind the grid of a cloud, as it lies in the air's one open list (body/air-buffer.ts). */
const GAS = 4096, held = (head: Uint32Array, words: Uint32Array) => { const air = new Uint32Array(4 + GAS + FUME_AT + words.length).fill(0x7fc00000, 4, 4 + GAS); new Float32Array(air.buffer)[3] = GAS; air.set(head, 4 + GAS); air.set(words, 4 + GAS + FUME_AT); return air; };
const blocks = readFileSync(new URL('./fume.old.txt', import.meta.url), 'utf8').split(/^(?=fume )/m).filter(Boolean).map(b => { const l = b.trim().split('\n'), [, name, hex] = l[0]!.split(' '); return { name: name!, words: Uint32Array.from(hex!.match(/.{8}/g)!, h => parseInt(h, 16)), light: l[1]!.split(' ').slice(1).map(Number), rays: l.slice(2).map(r => r.split(' ').map(Number)) }; });
it.skipIf(!able).each(blocks)('$name burns as its maker had it', ({ name, words, light, rays }) => {
  const seen = { at: [0, 0, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], entry: { kind: { fume: () => [{ mid: [0, 0, 0], reachM: 1, words }] }, item: { data: 0 } } } as unknown as Seen, now = fumesNow([seen], () => 1, BANDS as never)!;
  const air = held(now.head, words), scale = new Float32Array(now.head.buffer, 4 * FUME.scale, 3);
  const ask = new Float32Array(4 * (3 + 2 * rays.length)); ask.set(light.slice(0, 3)); ask.set(light.slice(3, 6).map((x, c) => x * scale[c]!), 4); ask.set(light.slice(6, 9).map((x, c) => x * scale[c]!), 8);
  rays.forEach((r, i) => { ask.set(r.slice(0, 3), 12 + 8 * i); ask.set(r.slice(3, 6), 16 + 8 * i); });
  const o = runNative(code, [air, ask, new Float32Array(8 * rays.length)], rays.length); let most = 0, off = 0, left = 0, met = 0, wrong = 0;
  rays.forEach((r, i) => { const was = r.slice(6, 9), is = [0, 1, 2].map(c => o[8 * i + c]! / scale[c]!); if ((r[12]! >= 0) !== (o[8 * i + 3]! >= 0)) wrong++; if (r[12]! >= 0) met++; most = Math.max(most, ...was); off = Math.max(off, ...was.map((x, c) => Math.abs(x - is[c]!))); left = Math.max(left, ...[0, 1, 2].map(c => Math.abs(r[9 + c]! - o[8 * i + 4 + c]!))); });
  if (process.env.SAY) rays.map((r, i) => [i, r[12]!, o[8 * i + 3]!, ...r.slice(6, 9), ...[0, 1, 2].map(c => o[8 * i + c]! / scale[c]!), r[10]!, o[8 * i + 5]!]).sort((a, b) => Math.abs(b[4]! - b[7]!) - Math.abs(a[4]! - a[7]!)).slice(0, 6).forEach(x => console.log('LOG', name, x.map(y => +y!.toPrecision(5)).join(' ')));
  if (process.env.SAY) console.log('LOG', name, JSON.stringify({ met, wrong, most, off, share: off / most, left }));
  expect(met).toBeGreaterThan(20); expect(wrong).toBeLessThanOrEqual(2); expect(off / most).toBeLessThan(0.06); expect(left).toBeLessThan(0.03);
}, 300_000);
/** Smoke::shade of the maker, line by line, on the same net. */
function shaded(w: Uint32Array, p: readonly number[], d: readonly number[]): number {
  const f = new Float32Array(w.buffer, w.byteOffset, w.length), n = [w[4]!, w[5]!, w[6]!], cell = f[7]!, most = f[13]!, lo = [f[1]!, f[2]!, f[3]!], hi = n.map((k, i) => lo[i]! + (k - 1) * cell * 0.9999), dens = (i: number, j: number, k: number) => ((w[15 + 2 * ((k * n[1]! + j) * n[0]! + i)]! & 0xffff) / 65535) ** 2 * most;
  let a = 0, e = 1e30; for (let k = 0; k < 3; k++) { const x = (lo[k]! - p[k]!) / d[k]!, y = (hi[k]! - p[k]!) / d[k]!; a = Math.max(a, Math.min(x, y)); e = Math.min(e, Math.max(x, y)); }
  if (a >= e) return 1; const h = (e - a) / 14; let tau = 0;
  for (let i = 0; i < 14; i++) { const q = p.map((x, k) => (x + d[k]! * (a + h * (i + 0.5)) - lo[k]!) / cell), c = q.map((x, k) => Math.min(Math.floor(Math.max(x, 0)), n[k]! - 2)), g = q.map((x, k) => x - c[k]!); let v = 0; for (let b = 0; b < 8; b++) { const o = [b & 1, b >> 1 & 1, b >> 2]; v += o.reduce((s, y, k) => s * (y ? g[k]! : 1 - g[k]!), 1) * dens(c[0]! + o[0]!, c[1]! + o[1]!, c[2]! + o[2]!); } tau += v * 0.62 * h; }
  return Math.exp(-0.8 * tau);
}
it.skipIf(!able).each(blocks.filter(b => b.words[0] === 5))('$name throws its shade as its maker had it', ({ words, rays }) => {
  const at = code.replace(/let o = asked[\s\S]*\}$/, 'out[id.x] = vec4f(fume_dimmed(fume_at(0u).data, asked[3u + 2u * id.x].xyz, asked[4u + 2u * id.x].xyz), 0.0, 0.0, 0.0);\n}'), seen = { at: [0, 0, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], entry: { kind: { fume: () => [{ mid: [0, 0, 0], reachM: 1, words }] }, item: { data: 0 } } } as unknown as Seen, now = fumesNow([seen], () => 1, BANDS as never)!;
  const air = held(now.head, words), ask = new Float32Array(4 * (3 + 2 * rays.length));
  rays.forEach((r, i) => { ask.set(r.slice(0, 3), 12 + 8 * i); ask.set(r.slice(3, 6), 16 + 8 * i); });
  const o = runNative(at, [air, ask, new Float32Array(4 * rays.length)], rays.length); let dark = 0;
  rays.forEach((r, i) => { const was = shaded(words, r.slice(0, 3), r.slice(3, 6)); if (was < 0.5) dark++; expect(Math.abs(o[4 * i]! - was), `ray ${i}`).toBeLessThan(0.01); });
  expect(dark).toBeGreaterThan(10);
}, 300_000);
it('takes light from ground, water and things alike', () => {
  const all = Object.entries(shaders()).filter(([n]) => n.includes('fume')), calls = (t: string, from: string) => t.split(from).length - 1;
  for (const [n, t] of all) expect(calls(t, 'fume_shade(') - 1, n).toBe((t.includes('fn land_light(') ? 1 : 0) + (t.includes('fn item_light(') ? 1 : 0) + (t.includes('fn cloud_over(') && t.includes('mist_depth(there, o.ways[k]') ? 1 : 0));
  expect(all.some(([, t]) => t.includes('o.beams[k] *= fume_shade('))).toBe(true);
});
