import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { shaders } from './engine/shaders';

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.wgsl') ? [join(dir, e.name)] : []);
const KIND: Record<string, string> = { '|': 'bit', '&': 'bit', '^': 'bit', '<<': 'shift', '>>': 'shift', '&&': 'both', '||': 'either', '<': 'than', '>': 'than', '<=': 'than', '>=': 'than', '==': 'than', '!=': 'than', '+': 'sum', '-': 'sum', '*': 'sum', '/': 'sum', '%': 'sum' };
const TEMPLATE = /\b(vec[234]|mat[234]x[234]|array|var|ptr|atomic|bitcast|texture_\w+)\s*<[^<>;{}]*>/g, AFTER = new Set(['return', 'if', 'while', 'switch', 'case', 'else']);
/**
 * Expressions that WGSL's grammar does not have, and naga reads all the same: | & ^ stand only with their own kind, a shift takes no sum, bit or second
 * shift beside it, and && does not meet ||, unless in brackets. Chrome refuses the whole shader for one of them.
 */
export function mixed(code: string): string[] {
  let text = code.replace(/\/\*[\s\S]*?\*\//g, x => x.replace(/[^\n]/g, ' ')).replace(/\/\/.*$/gm, '');
  for (let was = ''; was !== text;) { was = text; text = text.replace(TEMPLATE, (x, name: string) => name + x.replace(/[^\n]/g, '')); }
  const out: string[] = [], lines = text.split('\n'), open: string[][] = [[]];
  let line = 1, before = '';
  const end = () => {
    const ops = open[open.length - 1]!, kinds = ops.map(o => KIND[o]!), bad = kinds.includes('bit') && new Set(ops).size > 1 || kinds.includes('both') && kinds.includes('either')
      || kinds.some((k, i) => k === 'shift' && [kinds[i - 1], kinds[i + 1]].some(x => x === 'sum' || x === 'shift'));
    if (bad) out.push(`${line}: ${ops.join(' ')} | ${lines[line - 1]!.trim()}`);
    open[open.length - 1] = [];
  };
  for (const [t] of text.matchAll(/\n|[A-Za-z_]\w*|\d[\w.]*|\.\d\w*|<<=|>>=|->|\+\+|--|&&|\|\||<<|>>|[-+*/%&|^<>=!]=|\S/g)) {
    if (t === '\n') { line++; continue; }
    if (t === '(' || t === '[') open.push([]);
    else if (t === ')' || t === ']') { end(); if (open.length > 1) open.pop(); }
    else if (KIND[t] && (/[\w.)\]]$/.test(before) && !AFTER.has(before))) open[open.length - 1]!.push(t);
    else if (!KIND[t] && !/^[\w.@!~]/.test(t) || AFTER.has(t)) end();
    before = t;
  }
  return out;
}
it('mixes no operators that need brackets', () => {
  expect(mixed('fn f() -> u32 { return i.x | i.y << 12u | s << 24u; }')).toHaveLength(1);
  for (const bad of ['a & b == c', 'a && b || c', 'a << b + c', 'a | b & c', 'x[a ^ b | c]', 'a << 1u << 2u']) expect(mixed(`let q = ${bad};`), bad).toHaveLength(1);
  for (const good of ['(a & b) == c', '(a && b) || c', 'a << (b + c)', 'a | b | c', 'a < b << c && d > e', 'vec2<u32>(a, b).x & 3u', 'select(-a, &b, a - -b < c)', 'array<vec4<f32>, 4>(a, b)']) expect(mixed(`let q = ${good};`), good).toEqual([]);
  const texts: [string, string][] = [...files('src').map((f): [string, string] => [f, readFileSync(f, 'utf8')]), ...Object.entries(shaders())];
  expect(texts.flatMap(([name, code]) => mixed(code).map(x => `${name}:${x}`))).toEqual([]);
});
