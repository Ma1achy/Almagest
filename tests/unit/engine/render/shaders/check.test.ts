import { expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
// @ts-expect-error plain JavaScript, without types
import { bare, declarations, differences } from '../../../../../tools/checks/bindings/text.mjs';
// @ts-expect-error plain JavaScript, without types
import { exportsMoved, exportsOf } from '../../../../../tools/checks/bindings/exports.mjs';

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

it('compares a module held by a class by its members across a move and catches a changed re-export', () => {
  const root = mkdtempSync(join(process.cwd(), '.bindings-'));
  try {
    const source = join(root, 'src');
    mkdirSync(source);
    writeFileSync(join(root, 'tsconfig.json'), '{"compilerOptions":{"noLib":true,"types":[]}}');
    writeFileSync(join(source, 'values.ts'), 'export const pixels = 1, name = "view";');
    const hold = (module: string) => writeFileSync(join(source, 'page.ts'), `export class Page { private view!: typeof import('./${module}'); }`);
    const view = join(source, 'view.ts'), moved = join(source, 'view.dev.ts');
    writeFileSync(view, "export { pixels as value } from './values';");
    hold('view');
    const before = exportsOf(root);
    renameSync(view, moved);
    hold('view.dev');
    const after = exportsOf(root);
    writeFileSync(moved, "export { name as value } from './values';");
    expect(exportsMoved(after, exportsOf(root))).toEqual(['Page of src/page.ts has another type']);
    expect(exportsMoved(before, after)).toEqual([]);
  } finally { rmSync(root, { recursive: true }); }
});

it('compares iterator declarations by symbol and return type across independent programs', () => {
  const root = mkdtempSync(join(process.cwd(), '.bindings-'));
  try {
    mkdirSync(join(root, 'src'));
    writeFileSync(join(root, 'tsconfig.json'), '{"compilerOptions":{"lib":["es2015"],"types":[]}}');
    const page = join(root, 'src/page.ts');
    const declare = (name: string, value: string) => writeFileSync(page, `export class Page { [Symbol.${name}](): ${value} { return ${value === 'number' ? 1 : "''"}; } }`);
    declare('iterator', 'number');
    const before = exportsOf(root);
    expect(exportsMoved(before, exportsOf(root))).toEqual([]);
    declare('iterator', 'string');
    expect(exportsMoved(before, exportsOf(root))).toEqual(['Page of src/page.ts has another type']);
    declare('toPrimitive', 'number');
    expect(exportsMoved(before, exportsOf(root))).toEqual(['Page of src/page.ts has another type']);
  } finally { rmSync(root, { recursive: true }); }
});

it('compares a union of literal keys by its members across a file move', () => {
  const root = mkdtempSync(join(process.cwd(), '.bindings-'));
  try {
    mkdirSync(join(root, 'src'));
    writeFileSync(join(root, 'tsconfig.json'), '{"compilerOptions":{"types":[]}}');
    const file = join(root, 'src/paint.ts');
    const declare = (keys: string) => writeFileSync(file, `
      class Pipes<T> { items!: T }
      export class Paint {
        passes!: Record<${keys}, number>;
        pipes!: Pipes<Record<${keys}, number>>;
      }
    `);
    declare("'tones' | 'cutoff' | 'keep'");
    const before = exportsOf(root);
    declare("'keep' | 'cutoff' | 'tones'");
    expect(exportsMoved(before, exportsOf(root))).toEqual([]);
    declare("'keep' | 'cutoff' | 'sum'");
    expect(exportsMoved(before, exportsOf(root))).toEqual(['Paint of src/paint.ts has another type']);
  } finally { rmSync(root, { recursive: true }); }
});
