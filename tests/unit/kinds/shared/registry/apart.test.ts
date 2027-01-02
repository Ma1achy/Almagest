import { expect, it } from 'vitest';
import { WORLD_KINDS } from '../../../../../src/kinds/shared/registry/world';
import { barePage, read, worldOfKinds } from '../../../../../tools/checks/rules.mjs';

it('keeps each kind once and its drawing out of the world', () => {
  expect(new Set(WORLD_KINDS.map(k => k.id)).size).toBe(WORLD_KINDS.length);
  for (const k of WORLD_KINDS) expect(k.gpu, k.id).toBeUndefined();
});

it('lets no plain file of a kind reach a shader or the device', () => {
  const found = worldOfKinds(read('.'));
  expect(found.violations).toEqual([]);
  expect(found.files.filter(f => /^src\/kinds\/(?:[\w-]+\/){2}world\.ts$/.test(f)).length).toBeGreaterThanOrEqual(WORLD_KINDS.length);
  const bad = new Map([['src/kinds/shared/registry/world.ts', "import '../../life/a/world';"], ['src/kinds/life/a/world.ts', "import { b } from './b';"], ['src/kinds/life/a/b.ts', "import w from './c.wgsl?raw'; export const b = w;"], ['src/kinds/life/a/c.wgsl', '']]);
  expect(worldOfKinds(bad).violations.map(v => v.key)).toEqual(['src/kinds/life/a/b.ts: loads src/kinds/life/a/c.wgsl']);
  const family = new Map([
    ['src/kinds/life/a/world.ts', "import '../../../engine/simulate/matter/families/sample';"],
    ['src/engine/simulate/matter/families/sample.ts', "import w from './sample.wgsl?raw'; export const text = w;"],
    ['src/engine/simulate/matter/families/sample.wgsl', 'fn sample() {}'],
  ]);
  expect(worldOfKinds(family).violations).toEqual([]);
});

it('gives a page without the photograph the things and their work with no shader among them', () => {
  const files = new Map(read('.'));
  files.set('src/app/main.ts', "import '../session/things/crew'; import '../kinds/shared/registry/thing-jobs'; import '../kinds/shared/registry/world';");
  const found = barePage(files);
  expect(found.files).toContain('src/kinds/life/tree/world.ts');
  expect(found.files).not.toContain('src/kinds/life/tree/index.ts');
  expect(found.violations.filter(v => /things|kinds|makers/.test(v.key))).toEqual([]);
});
