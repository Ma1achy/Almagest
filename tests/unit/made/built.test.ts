/** Skins of built things in the shader (src/makers/craft/laid/built.wgsl) beside the old program's own numbers (built.old.txt, made by its built.rs): stone, brick, plaster, wood, straw, metal, concrete, cloth. */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { kindCode, layoutsOf } from '../../../src/engine/compose';
import { oldWorks } from '../../../src/kinds/old-works/index';
import { able, runNative } from './native';

it.skipIf(!able)('dresses as the old program did', () => {
  const rows = readFileSync(new URL('./built.old.txt', import.meta.url), 'utf8').trim().split('\n').map(l => l.split(' ').map(Number)), ask = new Float32Array(rows.length * 20);
  rows.forEach((r, i) => ask.set(r.slice(0, 19), 20 * i));
  const code = `${kindCode(oldWorks)}
const PIECE_WORDS = ${layoutsOf(oldWorks).piece.words}u;
@group(0) @binding(0) var<storage, read> pool: array<u32>;
@group(0) @binding(1) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(2) var<storage, read> asked: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let a = asked[5u * id.x]; let b = asked[5u * id.x + 1u]; let c = asked[5u * id.x + 2u]; let d = asked[5u * id.x + 3u]; let e = asked[5u * id.x + 4u];
  let m = OldMat(20u, u32(a.x), 0u, vec3f(d.w, e.x, e.y), vec3f(0.0), e.z, 0.04, c.w, c.z, d.y, d.x, d.z, vec3f(0.0));
  let o = built_dress(m, vec3f(1.0), 1.0, b.xy, a.yzw, vec3f(b.z, b.w, c.x), c.y);
  out[2u * id.x] = vec4f(o.n, o.rough); out[2u * id.x + 1u] = vec4f(o.refl, 0.0);
}`, out = runNative(code, [new Uint32Array(64), new Uint32Array(4096), ask, new Float32Array(8 * rows.length)], rows.length);
  const by = Array.from({ length: 8 }, () => ({ side: 0, sent: 0, rough: 0 }));
  rows.forEach((r, i) => { const o = out.subarray(8 * i), b = by[r[0]!]!, far = (x: number, y: number) => Math.max(...[0, 1, 2].map(c => Math.abs(o[x + c]! - r[y + c]!))); b.side = Math.max(b.side, far(0, 19)); b.sent = Math.max(b.sent, far(4, 22)); b.rough = Math.max(b.rough, Math.abs(o[3]! - r[25]!)); });
  for (const b of by) { expect(b.sent).toBeLessThan(2e-3); expect(b.rough).toBeLessThan(2e-3); expect(b.side).toBeLessThan(2e-2); }
}, 300_000);
