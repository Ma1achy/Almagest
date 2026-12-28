import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import { newKind } from '../../../../../tools/build/new-kind.mjs';

import.meta.glob('../../../../../src/kinds/*/*/example.test.ts', { eager: true });

it('adds a usable kind and its scenes in one folder without editing the register or engine', async () => {
  const root = mkdtempSync(resolve('kind-test-')), source = join(root, 'src'), kinds = join(source, 'kinds'), shared = join(kinds, 'shared');
  try {
    mkdirSync(shared, { recursive: true });
    const register = join(shared, 'registry');
    cpSync('src/kinds/shared/registry', register, { recursive: true });
    cpSync('src/kinds/shared/template', join(shared, 'template'), { recursive: true });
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
    expect(readdirSync(kinds)).toEqual(['shared']);
    expect(readdirSync(shared).sort()).toEqual(['registry', 'template', 'test-2']);
    expect(readdirSync(join(shared, 'test-2'))).toContain('example.test.ts');
    for (const dir of ['src', 'src/kinds']) for (const f of readdirSync(dir, { withFileTypes: true })) {
      if (f.isDirectory() && !['kinds', 'shared'].includes(f.name)) symlinkSync(resolve(dir, f.name), join(root, dir, f.name));
    }
    const { SCENES } = await import(/* @vite-ignore */ join(register, 'scenes.ts')) as typeof import('../../../../../src/kinds/shared/registry/scenes');
    const { WORLD_KINDS, sourceOfKind } = await import(/* @vite-ignore */ join(register, 'world.ts')) as typeof import('../../../../../src/kinds/shared/registry/world');
    const k = WORLD_KINDS.find(k => k.id === 'test-2')!, item = SCENES[k.id]![0]!.items[0]!;
    expect(sourceOfKind(k.id)).toBe('src/kinds/shared/test-2/world.ts');
    expect(k.reachM(item)).toBeGreaterThan(0);
  } finally { rmSync(root, { recursive: true }); }
});
