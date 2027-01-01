import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { rockRepeats } from './repeats.mjs';

const home = 'src/makers/land/terrain/rock-look/solid/', law = name => [home + name, readFileSync(home + name, 'utf8')];
const files = ['columns.wgsl', 'crag.wgsl', 'noise.wgsl', 'boulders.wgsl', 'blocks/shape.wgsl', 'blocks/placement.wgsl'].map(law);

it('leaves the one law of rock alone', () => {
  expect(rockRepeats(new Map(files))).toEqual([]);
});

it('names a second copy, in the same folder or any other, even with other numbers', () => {
  const copy = files[1][1].replaceAll('0.44', '0.5').replaceAll('14', '12').replaceAll('rock_crag_eval', 'rock_cliff_eval');
  for (const file of [home + 'crag-field.wgsl', 'src/kinds/land/planet/cliff.wgsl']) {
    const found = rockRepeats(new Map([...files, [file, copy]]));
    expect(found.length, file).toBeGreaterThan(10);
    expect(found.every(f => f.rule === 'rock' && f.what.includes('crag'))).toBe(true);
  }
});

it('leaves shaders alone that share no run of lines with the rock', () => {
  const other = 'fn water(p: vec3f) -> f32 {\n' + Array.from({ length: 20 }, (_, i) => `  let w${i} = sin(p.x * ${i}.0);\n`).join('') + '  return w0;\n}';
  expect(rockRepeats(new Map([...files, ['src/a.wgsl', other], ['src/b.wgsl', other]]))).toEqual([]);
});
