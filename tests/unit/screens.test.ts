import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { MARCH_WGSL } from '../../src/engine/volume/march-wgsl';
import screens from '../../src/engine/volume/shaders/sample/screens.wgsl?raw';
import glow from '../../src/engine/volume/shaders/sample/glow.wgsl?raw';
import { lcg } from './vt-fixture';

const ADDED = 40;
// The interpreter cannot move a struct in a private array: here the list is a buffer, written field by field.
const put = (at: string, from: string) => ['t', 'val', 'hi', 'stars', 'lines'].map(field => `screens[${at}].${field} = ${from}.${field};`).join(' ');
const part = screens.slice(screens.indexOf('struct VtMarchHit'), screens.indexOf('// q: a VT_PRIM_CLOUD'))
  .replace('var<private> screens: array<VtMarchHit, 16>;', '@group(0) @binding(2) var<storage, read_write> screens: array<VtMarchHit, 16>;')
  .replace('screens[place] = screens[place - 1u];', `let moved = screens[place - 1u]; ${put('place', 'moved')}`)
  .replace('screens[place] = added;', put('place', 'added'))
  .replace(/screens\[nearest\] = (VtMarchHit\(.*\));/, (_, joined: string) => `let joined = ${joined}; ${put('nearest', 'joined')}`);
it('keeps the screens in order and all of their dust, also past the length of the list', () => {
  const random = lcg(9), added = new Float32Array(4 * ADDED), out = new Float32Array(4 * 17).fill(NaN);
  for (let i = 0; i < ADDED; i++) added.set([5 * random(), .1 + random(), random(), 0], 4 * i);
  const code = `${part}
@group(0) @binding(0) var<storage, read_write> out: array<vec4f>;
@group(0) @binding(1) var<storage, read> clouds_in: array<vec4f>;
@compute @workgroup_size(1) fn main() {
  for (var i = 0u; i < ${ADDED}u; i++) { cloud_screen_add(clouds_in[i].x, clouds_in[i].y, clouds_in[i].z); }
  out[16] = vec4f(f32(screen_count));
  for (var i = 0u; i < screen_count; i++) { let held = screens[i]; out[i] = vec4f(held.t, held.val, held.hi, 0.0); }
}`;
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [out, added, new Float32Array(128)] });
  expect(out[64]).toBe(16);
  const sum = (list: Float32Array, n: number, at: number) => { let s = 0; for (let i = 0; i < n; i++) s += list[4 * i + at]!; return s; };
  for (const at of [1, 2]) expect(sum(out, 16, at) / sum(added, ADDED, at)).toBeCloseTo(1, 5);
  for (let i = 1; i < 16; i++) expect(out[4 * i]).toBeGreaterThanOrEqual(out[4 * (i - 1)]!);
});

it('gives a thing too small for a shape all of its light over the picture, at one depth', () => {
  const N = 64, WIDE = 6, out = new Float32Array(4 * N * N).fill(NaN);
  const code = `${part}
@group(0) @binding(0) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let off = (vec2f(id.xy) + 0.5) * ${2 * WIDE}.0 / ${N}.0 - ${WIDE}.0;
  screen_count = 0u;
  light_screen_add(2.5, dot(off, off), 0.8, vec4f(1.0, 2.0, 3.0, 4.0), 5.0);
  if (screen_count == 0u) { out[id.x + ${N}u * id.y] = vec4f(0.0); return; }
  out[id.x + ${N}u * id.y] = vec4f(screens[0].lines.x, screens[0].lines.w, screens[0].stars, screens[0].t);
}`;
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', [N, N, 1], { 0: [out, undefined, new Float32Array(128)] });
  const sum = [0, 1, 2].map(a => { let s = 0; for (let i = 0; i < N * N; i++) s += out[4 * i + a]!; return s * (2 * WIDE / N) ** 2; });
  [1, 4, 5].forEach((whole, a) => expect(sum[a]! / whole).toBeCloseTo(1, 4));
});

it('is one rule for both kernels, and each lays every screen in', () => {
  const kernel = (name: string) => MARCH_WGSL.slice(MARCH_WGSL.indexOf(`fn ${name}(`)).split(/\n@compute/)[0]!;
  expect(glow).toContain('cloud_screen_meet(s, ray, sys, q, ol, dl, lw)');
  expect(kernel('ks_denseN')).toContain('screens_begin(span, ray)');
  for (const name of ['ks_denseN', 'ks_prim']) expect(kernel(name).match(/ks_screen\(/g)).toHaveLength(2);
});
