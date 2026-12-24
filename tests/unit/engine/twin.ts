/** The shader of matter run by the wgsl_reflect interpreter, and beside its twin in TypeScript. A quarter of the 4096 points in each of matter-twin-*.test.ts, which run at once. */
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { matterAt, matterCode } from '../../../src/engine/matter/compose';
import { FAMILIES } from '../../../src/engine/matter/families/index';
import { KINDS } from '../../../src/engine/matter/kinds';
import { packMaterial, unpackMaterial } from '../../../src/engine/matter/row';
import { MatterTable } from '../../../src/engine/matter/table';
import { NONE, materialRow, type Cause, type Matter, type MaterialRow, type V3 } from '../../../src/engine/matter/types';

/** The interpreter multiplies in doubles and loses low bits: the same product in halves, which it keeps. */
const exact = (code: string) => { const out = code.replace('{ return a * b; }', '{ let lo = (a & 65535u) * (b & 65535u); let hi = ((a >> 16u) & 65535u) * (b & 65535u) + (a & 65535u) * ((b >> 16u) & 65535u); return lo + (hi & 65535u) * 65536u; }'); if (out === code) throw new Error('no mm to replace'); return out; };
/** The interpreter keeps whole numbers in structs as 32-bit floats, in which 0xffffffff becomes 0: it gets a mark for "none" that a float can hold.
 * Runs `body` for every one of `n` rows of eight numbers in `given`; it fills `out[o ..]`. */
export function run(words: Uint32Array, given: Float32Array, n: number, each: number, body: string): Float32Array {
  const out = new Float32Array(n * each);
  const exec = new WgslExec(new WgslParser().parse(`${exact(matterCode()).replace('0xffffffffu', '0xffff00u')}
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read> given: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let i = id.x; let o = i * ${each}u; ${body} }`));
  exec.dispatchWorkgroups('main', [n, 1, 1], { 0: { 0: words, 1: given, 2: out } });
  return out;
}

const flat = (m: Matter) => [...m.sub, ...m.share, ...m.n, m.rough, m.kelvin, m.shade, m.open, m.wet, m.film, m.filmUm, m.thickM, m.below];
const LOOK = `for (var k = 0u; k < 4u; k++) { out[o + k] = select(f32(m.sub[k]), -1.0, m.sub[k] == NO_ROW); out[o + 4u + k] = m.share[k]; }
  out[o + 8u] = m.n.x; out[o + 9u] = m.n.y; out[o + 10u] = m.n.z; out[o + 11u] = m.rough; out[o + 12u] = m.kelvin; out[o + 13u] = m.shade; out[o + 14u] = m.open; out[o + 15u] = m.wet;
  out[o + 16u] = select(f32(m.film), -1.0, m.film == NO_ROW); out[o + 17u] = m.film_um; out[o + 18u] = m.thick_m; out[o + 19u] = select(f32(m.below), -1.0, m.below == NO_ROW);`;
/** Points at random on every kind, 12 numbers each: place, row; normal, metres a pixel; cause. */
export function points(n: number, seed: number) {
  let state = seed * 7919 + 7;
  const random = () => (state = (state * 48271) % 2147483647) / 2147483647, between = (a: number, b: number) => a + (b - a) * random(), all = Object.values(KINDS), table = new MatterTable(), given = new Float32Array(12 * n);
  for (let i = 0; i < n; i++) {
    const r: MaterialRow = i % 20 ? all[i % all.length]!(1 + Math.floor(random() * 2 ** 31)) : materialRow({ seed: i, rough: random() }), z = between(-1, 1), a = between(0, 6.283), q = Math.sqrt(1 - z * z);
    given.set([between(-3, 3), between(-3, 3), between(-3, 3), table.add({ ...r, own: r.own.map(x => x * between(.8, 1.2)) }), q * Math.cos(a), q * Math.sin(a), z, 10 ** between(-4, 0), random(), random(), between(-1, 1), random() < .2 ? 0 : random()], 12 * i);
  }
  return { table, given };
}
export const LOOKS = 20;
export const SHADER = `let g = given[3u * i]; let h = given[3u * i + 1u]; let q = given[3u * i + 2u]; let m = mat_at(u32(g.w), g.xyz, h.xyz, h.w, Cause(q.x, q.y, q.z, q.w)); ${LOOK}`;
/** The largest difference of each point from its twin. */
export function apart(table: MatterTable, given: Float32Array, out: Float32Array): { far: number; family: string }[] {
  return Array.from({ length: given.length / 12 }, (_, i) => {
    const g = given.subarray(12 * i, 12 * i + 12), r = unpackMaterial(packMaterial(table.materials[g[3]!]!)), c: Cause = { edge: g[8]!, own: g[9]!, up: g[10]!, age: g[11]! };
    const far = flat(matterAt(r, [g[0]!, g[1]!, g[2]!], [g[4]!, g[5]!, g[6]!] as V3, g[7]!, c)).map((x, k) => { const w = x === NONE ? -1 : x, d = Math.abs(out[LOOKS * i + k]! - w) / Math.max(1, Math.abs(w)); return d >= 0 ? d : Infinity; });
    return { far: Math.max(...far), family: FAMILIES[r.family]!.id };
  });
}
export function twinTest(part: number): void {
  it(`the shader gives the twin of every family, from the same words, part ${part}`, () => {
    const { table, given } = points(1024, part), all = apart(table, given, run(table.words({ channels: [[[.65, 1]], [[.55, 1]], [[.45, 1]]], z: 0 }), given, 1024, LOOKS, SHADER)), sorted = all.map(x => x.far).sort((a, b) => a - b);
    expect(sorted[Math.floor(.95 * 1024)], 'most agree').toBeLessThan(1e-4);
    // Numbers in structs are kept in 32 bits: a border moves by 1e-7 m, which is seen where a pixel is 0.1 mm.
    expect(all.filter(x => x.far > .05), 'none is another surface').toEqual([]);
  }, 60000);
}
