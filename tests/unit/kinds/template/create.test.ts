import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import { newKind } from '../../../../tools/build/new-kind.mjs';

import.meta.glob('../../../../src/kinds/*/example.test.ts', { eager: true });

it('adds a usable kind and its scenes in one folder without editing the register or engine', async () => {
  const root = mkdtempSync(resolve('kind-test-')), kinds = join(root, 'src/kinds');
  try {
    mkdirSync(kinds, { recursive: true });
    for (const file of ['world.ts', 'scenes.ts', 'template']) cpSync(join('src/kinds', file), join(kinds, file), { recursive: true });
    const before = () => readdirSync(kinds, { recursive: true, withFileTypes: true })
      .filter(d => d.isFile() && !d.parentPath.endsWith('test-2'))
      .map(d => [d.name, readFileSync(join(d.parentPath, d.name), 'utf8')]);
    const original = before();
    for (const bad of ['../escape', 'Test', '-wrong', 'a--b', 'template']) expect(() => newKind(root, bad)).toThrow();
    newKind(root, 'test-2');
    expect(() => newKind(root, 'test-2')).toThrow();
    expect(before()).toEqual(original);
    expect(readdirSync(root)).toEqual(['src']);
    expect(readdirSync(join(root, 'src'))).toEqual(['kinds']);
    expect(readdirSync(kinds).sort()).toEqual(['scenes.ts', 'template', 'test-2', 'world.ts']);
    expect(readdirSync(join(kinds, 'test-2'))).toContain('example.test.ts');
    for (const dir of ['src', 'src/kinds']) for (const f of readdirSync(dir, { withFileTypes: true })) {
      if (f.isDirectory() && !['kinds', 'template'].includes(f.name)) symlinkSync(resolve(dir, f.name), join(root, dir, f.name));
    }
    const { SCENES } = await import(/* @vite-ignore */ join(kinds, 'scenes.ts')) as typeof import('../../../../src/kinds/scenes');
    const { WORLD_KINDS } = await import(/* @vite-ignore */ join(kinds, 'world.ts')) as typeof import('../../../../src/kinds/world');
    const k = WORLD_KINDS.find(k => k.id === 'test-2')!, item = SCENES[k.id]![0]!.items[0]!;
    expect(k.reachM(item)).toBeGreaterThan(0);
  } finally { rmSync(root, { recursive: true }); }
});
