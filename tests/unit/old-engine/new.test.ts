import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import { newKind } from '../../../tools/kinds/new.mjs';
import { posed } from './pose';

it('registers the new kind in KINDS and poses it in the old shader', async () => {
  const root = mkdtempSync(resolve('kind-test-old-')), kinds = join(root, 'src/kinds');
  try {
    mkdirSync(kinds, { recursive: true });
    for (const file of ['index.ts', 'world.ts', 'scenes.ts', 'template']) cpSync(join('src/kinds', file), join(kinds, file), { recursive: true });
    newKind(root, 'test-2');
    for (const dir of ['src', 'src/kinds']) for (const f of readdirSync(dir, { withFileTypes: true })) {
      if (f.isDirectory() && !['kinds', 'template'].includes(f.name)) symlinkSync(resolve(dir, f.name), join(root, dir, f.name));
    }
    const { KINDS } = await import(/* @vite-ignore */ join(kinds, 'index.ts')) as typeof import('../../../src/kinds');
    const { SCENES } = await import(/* @vite-ignore */ join(kinds, 'scenes.ts')) as typeof import('../../../src/kinds/scenes');
    const { WORLD_KINDS } = await import(/* @vite-ignore */ join(kinds, 'world.ts')) as typeof import('../../../src/kinds/world');
    expect(WORLD_KINDS.map(k => k.id)).toEqual(KINDS.map(k => k.id));
    const k = KINDS.find(k => k.id === 'test-2')!, item = SCENES[k.id]![0]!.items[0]!;
    expect(posed(k, item, 0, 1, 3)[0]!.every(p => Math.hypot(...p.p) > 0)).toBe(true);
  } finally { rmSync(root, { recursive: true }); }
});
