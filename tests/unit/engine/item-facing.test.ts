import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { KINDS } from '../../../src/kinds/index';
import { lightCode } from '../../../src/engine/surface/pipes';

it('lights the same side across a two-sided face for every kind and level', () => {
  // source: the landing leaf spans -0.56 to -0.21, crossing the former -0.3 cut.
  const cosines = [-.56, -.301, -.299, -.21, -.01, .01, .21, .56];
  const wrong: string[] = [];
  for (const kind of KINDS) {
    const code = lightCode(kind), start = code.indexOf('fn item_light(');
    const orient = code.slice(code.indexOf('skin.n = normalize(it.x', start), code.indexOf('if (tissue.front', start));
    expect(orient, kind.id).toContain('skin.n');
    const exec = new WgslExec(new WgslParser().parse(`
struct Head { x: vec3f, y: vec3f, z: vec3f, level: u32, mesh: u32 }
struct Surface { n: vec3f, through: vec3f }
@group(0) @binding(0) var<storage, read_write> data: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let input = data[id.x];
  let it = Head(vec3f(1,0,0), vec3f(0,1,0), vec3f(0,0,1), u32(input.z), u32(input.w));
  let m = Surface(vec3f(0,0,1), vec3f(0.5));
  var skin = m;
  let d = vec3f(input.x, 0, -input.y);
  ${orient}
  data[id.x] = vec4f(skin.n, 1);
}`));
    const cases = kind.levels.flatMap((spec, level) => [spec, ...spec.more ?? []].flatMap((mesh, index) =>
      mesh.corners === 0 && !mesh.needs ? [] : cosines.map(c => ({ level, index, c }))));
    expect(new Set(cases.map(c => c.level)).size, kind.id).toBe(kind.levels.length);
    const values = new Float32Array(cases.flatMap(({ level, index, c }) => [Math.sqrt(1 - c * c), c, level, index]));
    exec.dispatchWorkgroups('main', [cases.length, 1, 1], { 0: { 0: values } });
    const bad = cases.findIndex(({ c }, i) => values[4 * i + 2] !== Math.sign(c));
    if (bad >= 0) wrong.push(`${kind.id} level ${cases[bad]!.level} cosine ${cases[bad]!.c}`);
  }
  expect(wrong).toEqual([]);
});

