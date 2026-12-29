import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

// WGSL sets a `var` without a value to zero each time it is reached. Chrome's software adapter (seen in version 159) does so
// only once, so one inside a loop keeps what the last round left: `var x: f32; x += 1.0;` counts up. The starlight on the dust
// came out hundreds of times too strong that way, in coloured blocks. A variable that a loop adds to must be given its value.
const root = new URL('../../src/shaders/', import.meta.url);
const files = (readdirSync(root, { recursive: true }) as string[]).filter(f => f.endsWith('.wgsl')).sort();

/** `var x: T;` inside a loop whose first use adds to it. */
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
