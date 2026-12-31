import { expect, it } from 'vitest';
import page from '../../../../../src/engine/render/ground/page.wgsl?raw';
import { reachableShader } from '../../../../../src/engine/render/matter/surface/reachable';
import { add, cross, dot, scale, sub, unit } from '../../../../../src/core/math/vec';
import type { Vec3 } from '../../../../../src/core/physics/frames/coordinates';
import { able, runNative } from '../../../helpers/native';

const RADIUS_M = 1.7e6, SIDE = 16, CELLS = 64;
const ball = (u: number, v: number): Vec3 => scale(unit([1, 0.3 + 0.1 * u + 0.02 * v, 0.2 + 0.09 * v]), RADIUS_M);

function slopesLeft(code: string): number {
  const triangles = [2 * (5 * SIDE + 3), 2 * (5 * SIDE + 3) + 1], parts = [[0.8, 0.1, 0.1], [0.1, 0.8, 0.1], [0.1, 0.1, 0.8], [0.34, 0.33, 0.33]];
  const words: number[] = [];
  for (const triangle of triangles) {
    const second = triangle % 2, i = 3 + second, j = 5 + second, step = second ? -1 : 1;
    const uvs = [[i, j], [i + step, j], [i, j + step]].map(([a, b]) => [a! / SIDE, b! / SIDE] as const);
    const [o, a, b] = uvs.map(([u, v]) => ball(u, v)) as [Vec3, Vec3, Vec3];
    const e = sub(a, o), f = sub(b, o), n = unit(cross(e, f)), normal = dot(n, o) < 0 ? scale(n, -1) : n;
    const ee = dot(e, e), ef = dot(e, f), ff = dot(f, f), det = ee * ff - ef * ef;
    const alongE = scale(sub(scale(e, ff), scale(f, ef)), 1 / det), alongF = scale(sub(scale(f, ee), scale(e, ef)), 1 / det);
    for (const w of parts) {
      const at = add(add(scale(o, w[0]!), scale(a, w[1]!)), scale(b, w[2]!));
      words.push(...unit(at), triangle, ...normal, 0, ...scale(alongE, step / SIDE), uvs[0]![0] * w[0]! + uvs[1]![0] * w[1]! + uvs[2]![0] * w[2]!,
        ...scale(alongF, step / SIDE), uvs[0]![1] * w[0]! + uvs[1]![1] * w[1]! + uvs[2]![1] * w[2]!);
    }
  }
  const count = words.length / 16;
  const shader = reachableShader(`
const SOIL_SIDE = ${SIDE};
const RELIEF_CELLS = ${CELLS}.0;
struct Page { shell: vec4f }
fn inBasis(m: mat3x3f, v: vec3f) -> vec3f { return vec3f(dot(m[0], v), dot(m[1], v), dot(m[2], v)); }
@group(0) @binding(0) var<storage, read> pages: array<Page>;
@group(0) @binding(1) var<storage, read> given: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> output: array<f32>;
${code.slice(code.indexOf('struct PagePlace'), code.indexOf('var<private> pagePlace: PagePlace;'))}
var<private> pagePlace: PagePlace;
${['pageBasis', 'acrossGround', 'acrossM', 'ballLean'].map(name => code.slice(code.indexOf(`fn ${name}(`)).split('\n}\n')[0] + '\n}').join('\n')}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let a = given[4u * id.x]; let b = given[4u * id.x + 1u]; let c = given[4u * id.x + 2u]; let d = given[4u * id.x + 3u];
  pagePlace.basis = pageBasis(a.xyz);
  let chord = inBasis(pagePlace.basis, b.xyz);
  pagePlace.du = acrossGround(c.xyz, chord);
  pagePlace.dv = acrossGround(d.xyz, chord);
  output[id.x] = length(chord.xy / chord.z + ballLean(0u, u32(a.w), vec2f(c.w, d.w) * RELIEF_CELLS));
}`, ['main']);
  const left = runNative(shader, [new Float32Array([0, 0, 0, RADIUS_M]), new Float32Array(words), new Float32Array(count)], count);
  return Math.max(...left.subarray(0, count));
}

it.skipIf(!able)('lays every triangle of a smooth ball level, wherever in it a pixel lies', () => {
  expect(slopesLeft(page)).toBeLessThan(2e-5);
  expect(slopesLeft(page.replace('let half = 0.5 *', 'let half = 0.7 *'))).toBeGreaterThan(2e-4);
});
