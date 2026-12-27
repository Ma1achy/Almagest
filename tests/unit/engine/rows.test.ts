import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { RowLayout } from '../../../src/engine/rows';
import type { FieldType, Fields, RowSpec } from '../../../src/core/row-spec';

let state = 11;
const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
const TYPES: FieldType[] = ['f32', 'u32', 'vec2f', 'vec3f', 'vec4f', 'quat', 'material', 'unorm4', 'half2'];
const COUNT: Record<FieldType, number> = { f32: 1, u32: 1, vec2f: 2, vec3f: 3, vec4f: 4, quat: 4, material: 1, unorm4: 4, half2: 2 };
const value = (t: FieldType): unknown => t === 'u32' ? Math.floor(random() * 2 ** 24) : t === 'material' ? { seed: Math.floor(random() * 2 ** 20) } : t === 'f32' ? Math.fround(random() * 200 - 100)
  : Array.from({ length: COUNT[t] }, () => t === 'unorm4' ? Math.floor(random() * 256) / 255 : t === 'half2' ? Math.floor(random() * 2048) / 64 : Math.fround(random() * 200 - 100));
const block = (name: string): Fields => Object.fromEntries(Array.from({ length: 1 + Math.floor(random() * 5) }, (_, i) => [`${name}${i}`, TYPES[Math.floor(random() * TYPES.length)]!]));

describe('rows', () => {
  it('read back what was written, here and in the shader', () => {
    for (let round = 0; round < 25; round++) {
      const spec: RowSpec = { fixed: block('a'), time: block('b'), band: block('c') }, l = new RowLayout(spec, round % 2), at = 3, pool = new Uint32Array(at + l.words);
      const v = Object.fromEntries(l.fields.map(f => [f.name, value(f.type)])); l.write(v, pool, at, m => m.seed);
      const back = l.read(pool, at), flat = l.fields.flatMap(f => back[f.name]!);
      l.fields.forEach(f => { const want = f.type === 'material' ? (v[f.name] as { seed: number }).seed : v[f.name]; expect(back[f.name]).toEqual(want); });
      const out = new Float32Array(flat.length); let o = 0;
      const body = l.fields.map(f => COUNT[f.type] === 1 ? `out[${o++}] = f32(r.${f.name});` : ['x', 'y', 'z', 'w'].slice(0, COUNT[f.type]).map(c => `out[${o++}] = r.${f.name}.${c};`).join(' ')).join('\n');
      new WgslExec(new WgslParser().parse(`${l.wgsl('thing')}
@group(0) @binding(0) var<storage, read> pool: array<u32>;
@group(0) @binding(1) var<storage, read_write> out: array<f32>;
@compute @workgroup_size(1) fn main() { let r = thing_read(${at}u); ${body} }`)).dispatchWorkgroups('main', [1, 1, 1], { 0: { 0: pool, 1: out } });
      // The interpreter divides bytes by 255 a little off.
      flat.forEach((x, i) => expect(Math.abs(out[i]! - x) / Math.max(1, Math.abs(x))).toBeLessThan(2e-6));
    }
  });
  it('keep the blocks in order, and write one alone', () => {
    const l = new RowLayout({ band: { c: 'f32' }, time: { b: 'vec2f' }, fixed: { a: 'vec3f' } }); expect(l.blocks).toEqual({ fixed: { at: 0, words: 3 }, time: { at: 3, words: 2 }, band: { at: 5, words: 1 } });
    const w = new Uint32Array(6).fill(7); l.write({ c: 1 }, w, 0, () => 0, 'band'); expect([...w.subarray(0, 5)]).toEqual([7, 7, 7, 7, 7]); expect(new Float32Array(w.buffer)[5]).toBe(1);
  });
  it('say what is wrong', () => {
    expect(() => new RowLayout({ fixed: { a: 'f32' }, time: { a: 'f32' } })).toThrow("Two fields named 'a'"); expect(() => new RowLayout({ fixed: { aB: 'f32' } })).toThrow('no name');
    expect(() => new RowLayout({ fixed: { a: 'f32' } }).write({}, new Uint32Array(1), 0, () => 0)).toThrow("No value for 'a'");
  });
});
