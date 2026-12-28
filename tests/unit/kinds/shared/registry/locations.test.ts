import { readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import { WORLD_KINDS, sourceOfKind } from '../../../../../src/kinds/shared/registry/world';
import { lawsOf } from '../../../../../src/session/inquiry/laws';

it('shows the source of each kind even when its saved id differs from its folder', async () => {
  for (const kind of WORLD_KINDS) {
    const law = (await lawsOf('things', kind.id)).find(item => item.decides === 'record, size and growth');
    expect(law?.at, kind.id).toMatch(/^src\/kinds\/[^/]+\/[^/]+\/world\.ts$/);
    const module = await import(/* @vite-ignore */ resolve(law!.at));
    expect(Object.values(module), kind.id).toContain(kind);
  }
  expect((await lawsOf('things', 'far-wood')).at(-1)?.at).toBe('src/kinds/life/forest-canopy/world.ts');
  expect(await lawsOf('things', 'unknown')).toEqual(await lawsOf('things'));
});

it('loads no kind that is missing from the ordered list', async () => {
  const onDisk = readdirSync('src/kinds', { recursive: true, encoding: 'utf8' })
    .filter(path => /^[^/]+\/[^/]+\/world\.ts$/.test(path)).map(path => join('src/kinds', path));
  const apart = ['src/kinds/life/red-deer/world.ts', 'src/kinds/shared/registry/world.ts'];
  expect(onDisk.filter(path => !apart.includes(path)).sort()).toEqual(WORLD_KINDS.map(kind => sourceOfKind(kind.id)).sort());
});
