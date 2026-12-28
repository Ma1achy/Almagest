import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { places } from '../../../../../tools/checks/rules.mjs';

const files = new Map<string, string>();
for (const root of ['src/engine/render/drawn/lines', 'src/engine/render/drawn/sheets']) {
  for (const name of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
    const path = join(root, name);
    if (name.endsWith('.ts')) files.set(path, readFileSync(path, 'utf8'));
  }
}

it('keeps the sources of drawing formulas without claiming a second implementation in a retired shader', () => {
  const claims = (sources: Map<string, string>) => places(sources).filter(p => p.rule === 'twice');
  const planted = new Map(files).set('src/engine/drawn/lines/example.ts', '/** CPU twin of old.wgsl */');
  expect(claims(planted).map(p => p.file)).toEqual(['src/engine/drawn/lines/example.ts']);
  expect(claims(files)).toEqual([]);
});
