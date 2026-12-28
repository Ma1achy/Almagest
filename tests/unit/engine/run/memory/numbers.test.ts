import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { withRows } from '../../../../../src/core/memory/table';
import { blocks } from '../../../../../tools/build/rows/blocks';
import { numbers } from '../../../../../tools/build/rows/numbers';
import { grid, values } from '../../../../../tools/build/rows/values';

for (const table of [grid, ...values.map(([, values]) => values)]) {
  it(`restores each number in ${table.prefix} from the processor's record`, () => {
    const [file] = blocks.find(([, ...tables]) => tables.includes(table))!;
    const shader = readFileSync(file, 'utf8');
    for (const line of table.wgsl().split('\n')) {
      const key = line.split(/[: ]/)[1]!;
      expect(shader.match(new RegExp(`^const ${key}\\b`, 'gm')), key).toHaveLength(1);
      const changed = shader.replace(line, `const ${key} = 999999u;`);
      expect(changed, key).not.toBe(shader);
      expect(withRows(changed, table), key).toBe(shader);
    }
  });
}

it('refuses a non-finite value, a fractional count or an unsigned negative number', () => {
  expect(() => numbers('TEST', { f32: { SCALE: Infinity } }).wgsl()).toThrow(/SCALE/);
  expect(() => numbers('TEST', { integer: { SLOTS: 1.5 } }).wgsl()).toThrow(/SLOTS/);
  expect(() => numbers('TEST', { u32: { WIDTH: -1 } }).wgsl()).toThrow(/WIDTH/);
});
