// The check for pure moves (tools/moves): what it lets pass, and what it must not.
import { expect, it } from 'vitest';
// @ts-expect-error plain JavaScript, without types
import { bare, declarations, differences } from '../../../../tools/moves/text.mjs';
// @ts-expect-error plain JavaScript, without types
import { exportsMoved } from '../../../../tools/moves/exports.mjs';

const text = `enable f16;
struct Ray { o: vec3f, d: vec3f }
const A = 1.5; /* one /* inside */ another */
@group(0) @binding(3) var<storage, read_write> out_buf: array<u32>;
override N: u32 = 8u;
fn one(x: f32) -> f32 { return x * A; } // a word
@compute @workgroup_size(8, 8, 1) fn main(@builtin(global_invocation_id) id: vec3u) { out_buf[id.x >> 2u] = u32(one(f32(id.y))); }`;

it('names every declaration', () => {
  expect(declarations(text).map((d: { kind: string; name: string }) => `${d.kind} ${d.name}`)).toEqual(['enable enable f16 ;', 'struct Ray', 'const A', 'var out_buf', 'override N', 'fn one', 'fn main']);
});
it('comments, spaces and order are free', () => {
  const [head, ...rest] = bare(text).split('\n').filter((l: string) => l.trim());
  expect(differences(text, [head, ...rest.reverse()].join('\n\n  // moved\n').replace(/ \{ /g, '\n{\n\t'))).toEqual([]);
});
it.each([
  ['a number', '1.5', '1.50001', 'changed: const A'], ['a name', 'fn one(x', 'fn two(x', 'gone: fn one'], ['a binding', '@binding(3)', '@binding(4)', 'changed: var out_buf'],
  ['the group size', '(8, 8, 1)', '(8, 8)', 'changed: fn main'], ['a sign', 'x * A', 'x / A', 'changed: fn one'], ['access', ', read_write', '', 'changed: var out_buf'],
  ['two signs for one', '>> 2u', '> > 2u', 'changed: fn main'],
])('%s is not', (_what, a, b, says) => { expect(differences(text, text.replace(a, b)).join('\n')).toContain(says); });
it('a function that stands twice, and a directive that is no longer first', () => {
  expect(differences(text, `${text}\nfn one(x: f32) -> f32 { return x * A; }`)).toEqual(['1 times, now 2: fn one']);
  expect(differences(text, `${text.replace('enable f16;', '')}\nenable f16;`)).toEqual(['a directive stands after a declaration']);
});
it('a text that is cut off is refused, not compared', () => { expect(() => declarations('fn a() { return')).toThrow('ends inside'); expect(() => declarations('fn a() { } }')).toThrow('too many'); });
it('an export may change its file and nothing else', () => {
  const was = new Map([['a', [{ path: 'src/x.ts', text: '() => number' }]], ['b', [{ path: 'src/x.ts', text: 'string' }]]]);
  expect(exportsMoved(was, new Map([['a', [{ path: 'src/y.ts', text: '() => number' }]], ['b', [{ path: 'src/x.ts', text: 'string' }]]]))).toEqual([]);
  expect(exportsMoved(was, new Map([['a', [{ path: 'src/y.ts', text: '() => string' }]], ['c', [{ path: 'src/x.ts', text: 'string' }]]])))
    .toEqual(['a of src/y.ts has another type', 'b of src/x.ts is gone', 'c of src/x.ts is new']);
});
