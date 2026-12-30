import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { places } from '../../../../../tools/checks/rules.mjs';
import plug from '../../../../../src/makers/built/enclosures/plug';

it('keeps the enclosure plug readable without loading a maker and carries all host changes', () => {
  const files = new Map<string, string>();
  for (const directory of ['src/makers/built/anywhere', 'src/makers/built/enclosures']) {
    for (const file of readdirSync(directory)) {
      if (!file.endsWith('.ts')) continue;
      const path = directory + '/' + file;
      files.set(path, readFileSync(path, 'utf8'));
    }
  }
  expect(places(files)).toEqual([]);
  expect(plug.reads).toEqual([...plug.gives.enclosures.from, 'enclosures']);
});
