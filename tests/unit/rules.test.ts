import { describe, expect, it } from 'vitest';
import { SAYS, against, places, type Listed, type Rule } from '../../tools/rules.mjs';

type Files = Record<string, string>;
const found = (files: Files) => places(new Map(Object.entries(files)));
const rules = (files: Files) => found(files).map(p => p.rule);
const there: Files = { 'src/session/universe.ts': 'export type S = 1;', 'src/ui/screen.ts': 'export const a = 1;', 'src/engine/kind.ts': 'export type K = 1;', 'src/core/rng.ts': 'export const r = 1;', 'src/kinds/tree/index.ts': 'export const t = 1;', 'src/kinds/tree/bark.wgsl': 'const b = 1;' };

describe('each rule catches what is planted against it', () => {
  it.each<[Rule, string, string]>([
    ['layer', 'src/core/a.ts', "import type { K } from '../engine/kind';"],
    ['layer', 'src/core/b.ts', "export * from '../engine/kind';"],
    ['layer', 'src/core/c.ts', "const k = await import('../engine/kind');"],
    ['layer', 'src/core/d.ts', "let k: import('../engine/kind').K;"],
    ['kinds', 'src/kinds/fern/index.ts', "import { t } from '../tree';"],
    ['layer', 'src/engine/a.ts', "import { a } from '../ui/screen';"],
    ['layer', 'src/makers/tree/a.ts', "import type { K } from '../../engine/kind';"],
    ['layer', 'src/makers/a.wgsl', '// #import ../kinds/tree/bark.wgsl'],
    ['place', 'src/things/a.ts', 'export const a = 1;'],
    ['chance', 'src/ui/b.ts', 'const x = Math.random();'],
    ['clock', 'src/engine/c.ts', 'const now = Date.now();'],
    ['clock', 'src/engine/d.ts', 'const now = new Date();'],
    ['storage', 'src/engine/e.ts', "localStorage.getItem('a');"],
    ['storage', 'src/engine/f.ts', "globalThis.indexedDB.open('a');"],
    ['frame', 'src/universe/a.ts', "const f = childFrame(root, { id: 'scene', kind: 'galaxy', unitPc: 1 });"],
    ['stage', 'src/session/bare/a.ts', "import type { S } from '../universe';"],
  ])('%s in %s', (rule, file, text) => { expect(rules({ ...there, [file]: text })).toEqual([rule]); });
});

describe('what is allowed passes', () => {
  it.each<[string, string]>([
    ['src/core/a.ts', "import { r } from './rng';"],
    ['src/kinds/fern/index.ts', "import type { K } from '../../engine/kind';"],
    ['src/kinds/tree/form.ts', "import { t } from './index';"],
    ['src/kinds/index.ts', "import { t } from './tree';"],
    ['src/ui/a.ts', "import { a } from './screen'; const now = new Date(), s = localStorage;"],
    ['src/engine/a.ts', 'const day = new Date(0); // Math.random and Date.now() in a comment'],
    ['src/universe/a.ts', "const f = childFrame(root, { id: keyOf(address), kind: 'galaxy', unitPc: 1 });"],
    ['src/session/a.ts', "import type { S } from './universe';"],
    ['src/engine/b.ts', "const said = 'Date.now() localStorage Math.random()';"],
  ])('%s', (file, text) => { expect(rules({ ...there, [file]: text })).toEqual([]); });
});

describe('the list only shrinks', () => {
  const clock: Listed = { rule: 'clock', key: 'engine/a.ts: Date.now' };
  it('names a second place of the same text as new, and a mended one', () => {
    expect(against([clock], [clock, clock]).fresh).toEqual([clock]);
    expect(against([clock], [])).toEqual({ fresh: [], mended: [clock] });
  });
  it('keeps a place that moved with its folder', () => {
    const at = (dir: string) => found({ [`src/${dir}/gpu/a.ts`]: 'Date.now();' });
    expect(against(at('engine'), at('kinds/tree'))).toEqual({ fresh: [], mended: [] });
  });
});
it('every rule says what to do instead', () => { for (const text of Object.values(SAYS)) expect(text.split('. ').length).toBeGreaterThan(1); });
