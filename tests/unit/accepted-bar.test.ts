import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import source from '../../src/shaders/photometric/stellar-field.wgsl?raw';

const part = (name: string) => { const m = source.match(new RegExp(`\\nfn ${name}\\((.*\\}\\n|[\\s\\S]*?\\n\\}\\n)`)); if (!m) throw Error(name); return m[0]; };
/** The bar's light on its plane at (x, y), for a galaxy with this mark (stellar-volume.ts): 8 the accepted look with its groups placed, 0 the later laws. */
function bar(mark: number, at: [number, number][]) {
  const data = new Float32Array(at.flatMap(([x, y]) => [x, y, 0, 0])), code = `
    struct Clip { disc: vec4f, bar: vec4f, bulge: vec4f }
    const stellar_sys = 0u; const SECH2 = 0.5;
    var<private> clips: array<Clip, 1> = array<Clip, 1>(Clip(vec4f(2., ${mark.toFixed(1)}, 0., .1), vec4f(1., 0., .9, .3), vec4f(0.)));
    ${source.match(/const LENS_AREA.*\n/)![0]}${['sheet', 'accepted_look', 'al_placed', 'lens_axis', 'bar_part'].map(part).join('')}
    fn al_bar(p: vec3f, dz: f32) -> f32 { return -1.; }${part('bar_density')}
    @group(0) @binding(0) var<storage, read_write> at: array<vec4f>;
    @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) gid: vec3u) { let q = at[gid.x]; at[gid.x] = vec4f(bar_density(vec3f(q.xy, 0.), .02), 0., 0., 0.); }`;
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', at.length, { 0: [data] });
  return at.map((_, i) => data[4 * i]!);
}

it('has the plain bar of its pictures in the accepted look, and the bar with a lens by the later laws', () => {
  const at: [number, number][] = [[0, 0], [.2, .05], [.5, .1], [.7, 0], [.3, .2], [.85, .02], [1, 0]], plain = bar(8.8, at), lens = bar(0, at), k = plain[0]! / (1 - .0548);
  // As it was before the lens: one superellipse of .9 by .3, a generalised exponential.
  const was = at.map(([x, y]) => { const e = (x / .9) ** 2.7 + (y / .3) ** 2.7; return e >= 1 ? 0 : Math.exp(-2.904 * e ** .514403) - .0548; });
  plain.forEach((v, i) => expect(v / k, `place ${i}`).toBeCloseTo(was[i]!, 4));
  expect(k).toBeGreaterThan(0);
  expect(lens[3]! / lens[0]!).toBeLessThan(.8 * plain[3]! / plain[0]!);
});
