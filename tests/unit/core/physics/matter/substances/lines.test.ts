import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

it('keeps material rows and calculations readable', () => {
  const root = 'src/core/physics/matter/substances';
  const dense = readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter(file => file.endsWith('.ts'))
    .flatMap(file => readFileSync(join(root, file), 'utf8').split('\n')
      .flatMap((line, i) => line.length > 200 ? [`${file}:${i + 1}`] : []));
  expect(dense, 'Break long material rows at the properties they describe.').toEqual([]);
});
