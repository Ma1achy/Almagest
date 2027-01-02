import { readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import { WORLD_KINDS, sourceOfKind } from '../../../../../src/kinds/shared/registry/world';
import comet from '../../../../../src/kinds/cosmos/comet/plug';
import plume from '../../../../../src/kinds/built/plume/plug';
import type { WorldHost } from '../../../../../src/engine/render/level/open-world';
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

it('registers every world module in the ordered kind list or as a branch under stars', async () => {
  const onDisk = readdirSync('src/kinds', { recursive: true, encoding: 'utf8' })
    .filter(path => /^[^/]+\/[^/]+\/world\.ts$/.test(path)).map(path => join('src/kinds', path));
  const apart = ['src/kinds/life/red-deer/world.ts', 'src/kinds/shared/registry/world.ts'];
  const branches = [
    { path: 'src/kinds/built/plume/world.ts', plug: plume, open: () => plume.world.open(), root: 'plume' },
    { path: 'src/kinds/cosmos/comet/world.ts', plug: comet, open: () => comet.world.open({ wake() {} } as WorldHost), root: 'comet-tails/tail' },
  ];
  for (const { plug, open, root } of branches) {
    expect(plug.world.under).toEqual(['stars']);
    expect((await open()).roots).toEqual([root]);
  }
  const registered = [...WORLD_KINDS.map(kind => sourceOfKind(kind.id)), ...branches.map(branch => branch.path)];
  expect(onDisk.filter(path => !apart.includes(path)).sort()).toEqual(registered.sort());
});
