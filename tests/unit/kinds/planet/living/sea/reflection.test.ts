// The mirror of the old sea in the trace (old-water.wgsl `old_mirror`) beside the Rust it was written from (makers/sea/core/src/render.rs `water`).
// A trap of the interpreter (wgsl_reflect): a parameter overwrites a variable of the caller that has its name while the other arguments are still being worked out: with `let c = 2.0`,
// `f(50.0, 1.0 + c)` of `fn f(c: f32, d: f32)` gets 51 for d. Real compilers do not. Names in what is tested here are kept apart.
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import water from '../../../../../../src/kinds/planet/living/sea/reflection.wgsl?raw';
import world from '../../../../../../src/kinds/planet/living/world.wgsl?raw';
import { answer, seaCore } from '../../../../../../src/makers/sea/core';

const take = (text: string, name: string) => { const i = text.indexOf(`fn ${name}(`); return text.slice(i, text.indexOf('\n}', i) + 2); };
it('mirrors the same share and throws the same glitter', () => {
  const N = 500, el = 0.42, az = 0.9, given = new Float32Array(8 * N); let state = 77; const rnd = () => (state = (state * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < N; i++) {
    // Half of the looks lie near the star's mirror image, where the glitter is.
    const near = i % 2 === 0, up = near ? Math.min(Math.max(el + 0.5 * (rnd() - 0.5), 0.03), 1.5) : 0.02 + 1.5 * rnd(), a = near ? az + Math.PI + 0.6 * (rnd() - 0.5) : 2 * Math.PI * rnd(), xx = 10 ** (-4 + 2.6 * rnd()), yy = xx * (0.4 + 0.6 * rnd()), s = Math.sqrt(xx);
    given.set([s * (rnd() - 0.5), s * (rnd() - 0.5), xx, yy, 0.6 * (rnd() - 0.5) * yy, Math.cos(up) * Math.cos(a), Math.cos(up) * Math.sin(a), Math.sin(up)], 8 * i);
  }
  const c = seaCore.own(), at = c.room(given.length); new Float32Array(c.memory.buffer, at, given.length).set(given); c.glint(el, az); const old = answer(c), out = new Float32Array(2 * N);
  // The sky is dark here: what is left is the star. The ways of the plane are x and y.
  const code = `const PI_L = 3.14159265; struct Living { east: vec4f, north: vec4f } const living = Living(vec4f(1.0, 0.0, 0.0, 0.0), vec4f(0.0, 1.0, 0.0, 0.0));
fn dome_at(d: vec3f, wide: f32) -> vec4f { return vec4f(0.0); }
${take(world, 'fresnel_')}\n${take(water, 'slope_shade')}\n${take(water, 'old_mirror')}
@group(0) @binding(0) var<storage, read> given: array<f32>; @group(0) @binding(1) var<storage, read_write> out: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let o = id.x * 8u; let n = normalize(vec3f(-given[o], -given[o + 1u], 1.0)); let v = vec3f(given[o + 5u], given[o + 6u], given[o + 7u]);
  let m = old_mirror(vec3f(0.0, 0.0, 1.0), n, -v, vec3f(given[o + 2u], given[o + 3u], given[o + 4u]), 1.34, vec3f(${[Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)].join(', ')}), vec3f(1.0), vec3f(1.0), 0.00465); out[id.x * 2u] = m.w; out[id.x * 2u + 1u] = m.y; }`;
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', [N, 1, 1], { 0: { 0: given, 1: out } });
  const share: number[] = [], glitter: number[] = []; let lit = 0; for (let i = 0; i < N; i++) { share.push(Math.abs(out[2 * i]! - old[2 * i]!)); const g = old[2 * i + 1]!; glitter.push(Math.abs(out[2 * i + 1]! - g) / Math.max(g, 0.05)); if (g > 0.05) lit++; }
  expect(lit).toBeGreaterThan(60); expect(Math.max(...share)).toBeLessThan(1e-5); expect(Math.max(...glitter)).toBeLessThan(1e-4);
}, 120000);
