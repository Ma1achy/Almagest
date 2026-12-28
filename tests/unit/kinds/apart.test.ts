import { expect, it } from 'vitest';
import { WORLD_KINDS } from '../../../src/kinds/world';
import { barePage, read, worldOfKinds } from '../../../tools/checks/rules.mjs';

it('keeps each kind once and its drawing out of the world', () => {
  expect(new Set(WORLD_KINDS.map(k => k.id)).size).toBe(WORLD_KINDS.length);
  for (const k of WORLD_KINDS) expect(k.gpu, k.id).toBeUndefined();
});

it('lets no plain file of a kind reach a shader or the device', () => {
  const found = worldOfKinds(read('.'));
  expect(found.violations).toEqual([]);
  expect(found.files.filter(f => /^src\/kinds\/[\w-]+\/world\.ts$/.test(f)).length).toBeGreaterThanOrEqual(WORLD_KINDS.length);
  const bad = new Map([['src/kinds/world.ts', "import './a/world';"], ['src/kinds/a/world.ts', "import { b } from './b';"], ['src/kinds/a/b.ts', "import w from './c.wgsl?raw'; export const b = w;"], ['src/kinds/a/c.wgsl', '']]);
  expect(worldOfKinds(bad).violations.map(v => v.key)).toEqual(['src/kinds/a/b.ts: loads src/kinds/a/c.wgsl']);
});

it('gives a page without the photograph the things and their work with no shader among them', () => {
  const files = new Map(read('.'));
  files.set('src/app/main.ts', "import '../session/things/crew'; import '../kinds/thing-jobs'; import '../kinds/world';");
  const found = barePage(files);
  expect(found.files).toContain('src/kinds/tree/world.ts');
  expect(found.files).not.toContain('src/kinds/tree/index.ts');
  expect(found.violations.filter(v => /things|kinds|makers/.test(v.key))).toEqual([]);
});
