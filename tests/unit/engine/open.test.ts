/** The share of the sky that a corner sees (src/engine/light/open.ts), beside sums on paper; and the word that carries it with a normal (kind.wgsl short_way, makers/craft/laid/mesh.ts pack). */
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { pack } from '../../../src/makers/craft/laid/mesh';
import kindWgsl from '../../../src/engine/kind.wgsl?raw';
import { skied, type OpenMesh } from '../../../src/engine/light/open';

type P = readonly [number, number, number];
/** Flat faces, each of `mats[i]`, in squares of a metre or so as the makers lay them. */
function faces(all: readonly { at: P; u: P; v: P; n: P; mat?: number }[]): OpenMesh {
  const p: number[] = [], n: number[] = [], f: number[] = [], m: number[] = [];
  for (const { at, u, v, n: w, mat = 0 } of all) { const a = Math.ceil(Math.hypot(...u) / 1.5), b = Math.ceil(Math.hypot(...v) / 1.5), o = p.length / 3; for (let j = 0; j <= b; j++) for (let i = 0; i <= a; i++) { p.push(...at.map((x, k) => x + u[k]! * i / a + v[k]! * j / b)); n.push(...w); } for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) { const q = o + j * (a + 1) + i; f.push(q, q + 1, q + a + 2, q, q + a + 2, q + a + 1); m.push(mat, mat); } }
  return { corners: p.length / 3, triangles: m.length, p, n, f, m };
}
const ONE = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
const share = (M: OpenMesh, passes = (_: number) => 0, copies = [ONE]) => { skied({ meshes: [M], copies: copies.map(m => ({ mesh: 0, m })) }, [0, 0, 1.6], passes); return (x: number, y: number, z: number): number => { let b = 0, d = 1e9; for (let i = 0; i < M.corners; i++) { const e = Math.hypot(M.p[3 * i]! - x, M.p[3 * i + 1]! - y, M.p[3 * i + 2]! - z); if (e < d) { d = e; b = i; } } return M.s![b]!; }; };
const floor = (w: number, l: number, z = 0, n: P = [0, 0, 1], mat = 0) => ({ at: [-w / 2, -l / 2, z] as P, u: [w, 0, 0] as P, v: [0, l, 0] as P, n, mat });
const sides = (w: number, l: number, h: number) => [-1, 1].map(s => ({ at: [s * w / 2, -l / 2, 0] as P, u: [0, l, 0] as P, v: [0, 0, h] as P, n: [-s, 0, 0] as P }));
const ends = (w: number, l: number, h: number) => [-1, 1].map(s => ({ at: [-w / 2, s * l / 2, 0] as P, u: [w, 0, 0] as P, v: [0, 0, h] as P, n: [0, -s, 0] as P }));

it('is all of it on open ground, and what a long street leaves', () => {
  expect(share(faces([floor(30, 30)]))(0, 0, 0)).toBeGreaterThan(0.99);
  // Between two endless walls, from the middle of the floor: the sine of the angle to their tops.
  for (const [w, h] of [[8, 8], [6, 12], [12, 5]] as const) { const s = share(faces([floor(w, 60), ...sides(w, 60, h)])); const off = s(0, 0, 0) - Math.sin(Math.atan(w / 2 / h)); expect(Math.abs(off), `${w} by ${h}`).toBeLessThan(0.08); }
});
it('is none in a room, some with a hole in its roof, and more with a pane there', () => {
  const room = [floor(6, 6), ...sides(6, 6, 3), ...ends(6, 6, 3)]; expect(share(faces([...room, floor(6, 6, 3, [0, 0, -1])]))(0, 0, 0)).toBeLessThan(0.04);
  const glass = share(faces([...room, floor(6, 6, 3, [0, 0, -1], 1)]), m => m); expect(glass(0, 0, 0)).toBeGreaterThan(0.35);
  const cloth = share(faces([...room, floor(6, 6, 3, [0, 0, -1], 1)]), m => 0.5 * m)(0, 0, 0); expect(cloth).toBeGreaterThan(0.12); expect(cloth).toBeLessThan(0.75 * glass(0, 0, 0));
});
it('goes with where a copy stands: free alone, less beside walls', () => {
  const M = faces([floor(4, 4)]), walls = faces(sides(8, 40, 9)); skied({ meshes: [M, walls], copies: [{ mesh: 0, m: ONE }, { mesh: 1, m: ONE }] }, [0, 0, 1.6], () => 0); expect(M.s![Math.floor(M.corners / 2)]!).toBeLessThan(0.6);
});
it('travels in a word with its normal', () => {
  const ways = Array.from({ length: 60 }, (_, i) => { const z = 1 - 2 * (i + 0.5) / 60, a = i * 2.4, r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; }), s = ways.map((_, i) => i / 59), n = ways.length;
  const { words } = pack({ p: Array<number>(3 * n).fill(0), n: ways.flat(), uv: Array<number>(2 * n).fill(0), c: Array<number>(4 * n).fill(1), mat: Array<number>(n).fill(0), index: [], s }, true), asked = Uint32Array.from({ length: n }, (_, i) => words[6 * i + 3]!), out = new Float32Array(8 * n), from = kindWgsl.indexOf('// A unit vector in two numbers'), short = kindWgsl.indexOf('// A unit vector and a share');
  new WgslExec(new WgslParser().parse(`@group(0) @binding(0) var<storage, read> asked: array<u32>;\n@group(0) @binding(1) var<storage, read_write> out: array<vec4f>;\n${kindWgsl.slice(from, kindWgsl.indexOf('// Size of a thing'))}\n${kindWgsl.slice(short, kindWgsl.indexOf('// How a part of a thing lies now'))}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let w = asked[id.x]; let v = short_way(w); out[2u * id.x] = vec4f(v, f32((w >> 24u) & 255u) / 255.0); let q = short_word(v, f32((w >> 24u) & 255u) / 255.0); out[2u * id.x + 1u] = vec4f(short_way(q), f32((q >> 24u) & 255u) / 255.0); }`)).dispatchWorkgroups('main', [n, 1, 1], { 0: { 0: asked, 1: out } });
  ways.forEach((w, i) => { for (const o of [0, 4]) { expect(w[0]! * out[8 * i + o]! + w[1]! * out[8 * i + o + 1]! + w[2]! * out[8 * i + o + 2]!, `way ${i}`).toBeGreaterThan(0.999998 - (o ? 1e-6 : 0)); expect(out[8 * i + o + 3]!).toBeCloseTo(s[i]!, 2); } });
});
