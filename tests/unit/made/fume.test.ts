/** Fire and smoke in the shader (src/shaders/photometric/body/fume.wgsl) beside the maker's own numbers for the same rays (fume.old.txt, written by a program over src/made/core, fire.rs, 25 December 2026). */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { fumesNow } from '../../../src/engine/surface/fume';
import type { Seen } from '../../../src/engine/items';
import { FUME, FUME_AT } from '../../../src/photometric/body/fume';
import { able, runNative } from './native';

const BANDS = { channels: [[[0.61, 1]], [[0.55, 1]], [[0.465, 1]]] as [number, number][][], z: 0 };
const wgsl = readFileSync(new URL('../../../src/shaders/photometric/body/fume.wgsl', import.meta.url), 'utf8').split('fn fume_dice(')[0]!;
const code = `struct AirData { fumes: array<u32> }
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
const blocks = readFileSync(new URL('./fume.old.txt', import.meta.url), 'utf8').split(/^(?=fume )/m).filter(Boolean).map(b => { const l = b.trim().split('\n'), [, name, hex] = l[0]!.split(' '); return { name: name!, words: Uint32Array.from(hex!.match(/.{8}/g)!, h => parseInt(h, 16)), light: l[1]!.split(' ').slice(1).map(Number), rays: l.slice(2).map(r => r.split(' ').map(Number)) }; });
it.skipIf(!able).each(blocks)('$name burns as its maker had it', ({ name, words, light, rays }) => {
  const seen = { at: [0, 0, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], entry: { kind: { fume: () => [{ mid: [0, 0, 0], reachM: 1, words }] }, item: { data: 0 } } } as unknown as Seen, now = fumesNow([seen], () => 1, BANDS as never)!;
  const air = new Uint32Array(FUME_AT + words.length), scale = new Float32Array(now.head.buffer, 4 * FUME.scale, 3); air.set(now.head); air.set(words, FUME_AT);
  const ask = new Float32Array(4 * (3 + 2 * rays.length)); ask.set(light.slice(0, 3)); ask.set(light.slice(3, 6).map((x, c) => x * scale[c]!), 4); ask.set(light.slice(6, 9).map((x, c) => x * scale[c]!), 8);
  rays.forEach((r, i) => { ask.set(r.slice(0, 3), 12 + 8 * i); ask.set(r.slice(3, 6), 16 + 8 * i); });
  const o = runNative(code, [air, ask, new Float32Array(8 * rays.length)], rays.length); let most = 0, off = 0, left = 0, met = 0, wrong = 0;
  rays.forEach((r, i) => { const was = r.slice(6, 9), is = [0, 1, 2].map(c => o[8 * i + c]! / scale[c]!); if ((r[12]! >= 0) !== (o[8 * i + 3]! >= 0)) wrong++; if (r[12]! >= 0) met++; most = Math.max(most, ...was); off = Math.max(off, ...was.map((x, c) => Math.abs(x - is[c]!))); left = Math.max(left, ...[0, 1, 2].map(c => Math.abs(r[9 + c]! - o[8 * i + 4 + c]!))); });
  if (process.env.SAY) rays.map((r, i) => [i, r[12]!, o[8 * i + 3]!, ...r.slice(6, 9), ...[0, 1, 2].map(c => o[8 * i + c]! / scale[c]!), r[10]!, o[8 * i + 5]!]).sort((a, b) => Math.abs(b[4]! - b[7]!) - Math.abs(a[4]! - a[7]!)).slice(0, 6).forEach(x => console.log('LOG', name, x.map(y => +y!.toPrecision(5)).join(' ')));
  if (process.env.SAY) console.log('LOG', name, JSON.stringify({ met, wrong, most, off, share: off / most, left }));
  expect(met).toBeGreaterThan(20); expect(wrong).toBeLessThanOrEqual(2); expect(off / most).toBeLessThan(0.06); expect(left).toBeLessThan(0.03);
}, 300_000);
