import { expect, it } from 'vitest';
import page from '../../../../../src/engine/render/ground/page.wgsl?raw';
import { reachableShader } from '../../../../../src/engine/render/matter/surface/reachable';
import { add, cross, dot, scale, sub, unit } from '../../../../../src/core/math/vec';
import { direction, faceOf } from '../../../../../src/core/math/geometry/cube';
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
fn inBasis(m: mat3x3f, v: vec3f) -> vec3f { return vec3f(dot(m[0], v), dot(m[1], v), dot(m[2], v)); }
@group(0) @binding(0) var<storage, read> given: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> output: array<f32>;
${code.slice(code.indexOf('struct PagePlace'), code.indexOf('var<private> pagePlace: PagePlace;'))}
var<private> pagePlace: PagePlace;
struct FacetCircle { fromM: vec2f, wide2: f32 }
${['pageBasis', 'acrossGround', 'acrossM', 'facetCircle', 'ballLean'].map(name => code.slice(code.indexOf(`fn ${name}(`)).split('\n}\n')[0] + '\n}').join('\n')}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let a = given[4u * id.x]; let b = given[4u * id.x + 1u]; let c = given[4u * id.x + 2u]; let d = given[4u * id.x + 3u];
  pagePlace.basis = pageBasis(a.xyz);
  let chord = inBasis(pagePlace.basis, b.xyz);
  pagePlace.du = acrossGround(c.xyz, chord);
  pagePlace.dv = acrossGround(d.xyz, chord);
  output[id.x] = length(chord.xy / chord.z + ballLean(${RADIUS_M}.0, u32(a.w), vec2f(c.w, d.w) * RELIEF_CELLS));
}`, ['main']);
  const left = runNative(shader, [new Float32Array(words), new Float32Array(count)], count);
  return Math.max(...left.subarray(0, count));
}

it.skipIf(!able)('lays every triangle of a smooth ball level, wherever in it a pixel lies', () => {
  expect(slopesLeft(page)).toBeLessThan(2e-5);
  expect(slopesLeft(page.replace('let half = 0.5 *', 'let half = 0.7 *'))).toBeGreaterThan(2e-4);
});

it.skipIf(!able)('raises a ray of light over a ball as a straight line rises, a few steps away and half round it', () => {
  const rises = (code: string) => {
    const cases = [[1.74e6, 0.02, 3e-6], [1.74e6, 0.4, 0.05], [2e4, -0.3, 0.9], [2e4, 0, 1.2]] as const;
    const out = runNative(`
@group(0) @binding(0) var<storage, read> given: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> output: array<f32>;
${code.slice(code.indexOf('fn rayRiseM(')).split('\n}\n')[0]}
}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let g = given[id.x]; output[id.x] = rayRiseM(g.x, g.y, g.z); }`,
    [new Float32Array(cases.flatMap(row => [...row, 0])), new Float32Array(4)], 4);
    return cases.map(([radius, elevation, turn], i) => {
      const s = radius * Math.sin(turn) / Math.cos(elevation + turn), up = radius + s * Math.sin(elevation), along = s * Math.cos(elevation);
      return Math.abs(out[i]! / (Math.hypot(up, along) - radius) - 1);
    });
  };
  for (const off of rises(page)) expect(off).toBeLessThan(2e-3);
  expect(Math.max(...rises(page.replace('/ cos(elevation + turn);', ';')))).toBeGreaterThan(0.05);
});

it.skipIf(!able)('follows a straight way round a ball from page to page and over the edges of its cube', () => {
  const at = [[0, 3, 5, 2], [1, 0, 0, 0], [3, 1, 1, 1], [4, 8, 200, 31]] as const, count = at.length;
  const given: number[] = [], wanted: number[] = [], step = 1e-4;
  for (const [face, level, i, j] of at) {
    const wide = 2 ** level, texel = (d: Vec3) => { const on = faceOf(d); expect(on.face).toBe(face); return [((on.u + 1) / 2 * wide - i) * CELLS, ((on.v + 1) / 2 * wide - j) * CELLS]; };
    const up = direction(face, 2 * (i + 0.3) / wide - 1, 2 * (j + 0.6) / wide - 1), way = unit(cross(up, [0.3, -0.5, 0.81]));
    const here = texel(up), ahead = texel(unit(add(up, scale(way, step)))), behind = texel(unit(sub(up, scale(way, step))));
    given.push(face, level, i, j, ...up, 0, ...way, 0);
    wanted.push(...here, ...ahead.map((x, c) => (x - behind[c]!) / (2 * step)));
  }
  const cut = (name: string) => page.slice(page.indexOf(`fn ${name}(`)).split('\n}\n')[0] + '\n}';
  const seen = runNative(`
const RELIEF_CELLS = ${CELLS}.0;
struct Page { tile: vec4u }
struct Given { tile: vec4f, up: vec4f, way: vec4f }
@group(0) @binding(0) var<storage, read> given: array<Given>;
@group(0) @binding(1) var<storage, read_write> output: array<vec4f>;
var<private> pages: array<Page, 1>;
${cut('texelsOver')}
${cut('uvAround')}
${page.split('\n').find(line => line.startsWith('fn uvOver('))}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let g = given[id.x];
  pages[0].tile = vec4u(g.tile);
  let over = texelsOver(0u, g.up.xyz);
  output[id.x] = vec4f(uvOver(0u, g.up.xyz), dot(g.way.xyz, over[0]), dot(g.way.xyz, over[1]));
}`, [new Float32Array(given), new Float32Array(4 * count)], count);
  for (let k = 0; k < 4 * count; k++) expect(Math.abs(seen[k]! - wanted[k]!), `${k}`).toBeLessThan(k % 4 < 2 ? 0.02 : 1e-3 * Math.hypot(wanted[4 * (k >> 2) + 2]!, wanted[4 * (k >> 2) + 3]!));
});
