// What stands in water, seen from above it (src/engine/surface/under.wgsl): the notes of the spheres' trace are read as they were written, and the light that comes from behind a thing is taken out once.
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import under from '../../../src/engine/surface/under.wgsl?raw';
import join from '../../../src/engine/surface/join.wgsl?raw';
import world from '../../../src/shaders/photometric/body/living/world.wgsl?raw';

const line = (text: string, from: string) => { const i = text.indexOf(from); expect(i, from).toBeGreaterThan(-1); return text.slice(i, text.indexOf('\n', i)); };
/** Rows of bed m, fall, lets, m to the thing; out: bed, fall, lets, share of a thing's light, share of the water's own light that is taken out by a thing that fills the pixel. */
function run(rows: number[][], k: number): number[][] {
  const out = new Float32Array(8 * rows.length), gone = /\* \((1\.0 - \(1\.0 - under_leaves.*)\), vec3f\(0\.0\)\)/.exec(line(join, '    if (u.lets > 0.0) { light = max('))![1]!.replace('eye.sea.rgb', 'k').replace('eye.sea.rgb', 'k').replace('(t - far) * 1000.0', 'r.w');
  new WgslExec(new WgslParser().parse(`${line(world, 'struct StillWater')}
${under.slice(under.indexOf('struct Under'), under.indexOf('fn under_at'))}
${line(under, 'fn under_leaves')}
@group(0) @binding(0) var<storage, read> rows: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> out: array<vec4f>;
var<private> mirrored: StillWater;
${line(world, 'fn mirrored_under')}
// The interpreter keeps a whole number in a vector as a float: the word goes by itself.
fn read_back(word: u32) -> Under { return ${/return (Under\(w\.z.*\));/.exec(under)![1]!.replace('w.z', '7u').replaceAll('w.w', 'word')}; }
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let r = rows[id.x]; let k = vec3f(${k.toFixed(4)});
  mirrored.bed = r.x; mirrored.fall = r.y; mirrored.lets = r.z;
  let u = read_back(mirrored_under());
  out[2u * id.x] = vec4f(u.bed, u.fall, u.lets, under_leaves(k, r.w, u).x);
  let g = ${gone};
  out[2u * id.x + 1u] = vec4f(g, 1.0);
}`)).dispatchWorkgroups('main', [rows.length, 1, 1], { 0: { 0: new Float32Array(rows.flat()), 1: out } });
  return rows.map((_, i) => [...out.subarray(8 * i, 8 * i + 5)]);
}
it('notes come back as they were written', () => { run([[3.2, 0.5, 0.53, 1], [0, 1, 0.1, 0], [90000, 0.02, 0.5, 3]], 0.1).forEach((x, i) => { const r = [[3.2, 0.5, 0.53], [0, 1, 0.1], [60000, 0.02, 0.5]][i]!; expect(Math.abs(x[0]! - r[0]!)).toBeLessThan(1e-3 * r[0]! + 1e-6); expect(x[1]).toBeCloseTo(r[1]!, 2); expect(x[2]).toBeCloseTo(r[2]!, 2); }); });
it('a thing by the surface hides what lies behind it, one far down nothing; over a near bed the whole light of the bed goes', () => {
  const [top, deep, bed, half] = run([[4000, 1, 0.5, 0], [4000, 1, 0.5, 900], [0.5, 1, 0.5, 0.49], [4000, 1, 0.5, 5]], 0.1);
  expect(top![3]).toBeCloseTo(1, 5); expect(top![4]).toBeCloseTo(1, 5); expect(deep![3]).toBeLessThan(1e-10); expect(deep![4]).toBeLessThan(1e-6); expect(bed![4]).toBeGreaterThan(0.99); expect(half![3]).toBeCloseTo(Math.exp(-0.5), 3); expect(half![4]).toBeCloseTo(half![3]!, 3);
});
