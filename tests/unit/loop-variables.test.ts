import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const root = new URL('../../src/', import.meta.url);
const files = (readdirSync(root, { recursive: true }) as string[]).filter(f => f.endsWith('.wgsl')).sort();

export function addsToUnset(source: string): string[] {
  const code = source.replace(/\/\/[^\n]*/g, c => ' '.repeat(c.length)), found: string[] = [], blocks: boolean[] = [];
  let loop = false;
  for (const m of code.matchAll(/\b(for|while|loop)\b|[{}]|\bvar\s+(\w+)\s*:\s*[^;={}]+;/g)) {
    if (m[1]) loop = true;
    else if (m[0] === '{') { blocks.push(loop); loop = false; }
    else if (m[0] === '}') blocks.pop();
    else if (blocks.includes(true)) {
      const use = new RegExp(`\\b${m[2]}\\b((?:\\[[^\\]]*\\]|\\.\\w+)*)\\s*(\\+|-|\\*|/)?=(?!=)`).exec(code.slice(m.index + m[0].length));
      if (use?.[2]) found.push(`line ${code.slice(0, m.index).split('\n').length}: ${m[0]}`);
    }
  }
  return found;
}

it('sees the fault where there is one', () => {
  expect(addsToUnset('fn f() { for (var i = 0u; i < 4u; i++) { var a: array<f32, 4>; a[i] += 1.0; } }')).toHaveLength(1);
  expect(addsToUnset('fn f() { for (var i = 0u; i < 4u; i++) { var a = array<f32, 4>(); a[i] += 1.0; } }')).toEqual([]);
  expect(addsToUnset('fn f() { for (var i = 0u; i < 4u; i++) { var a: f32; a = 1.0; a += 1.0; } }')).toEqual([]);
});
it.each(files)('%s gives each variable a loop adds to its value', f => {
  expect(addsToUnset(readFileSync(new URL(f, root), 'utf8'))).toEqual([]);
});
