import { describe, expect, it } from 'vitest';
import { MOST, SAYS, against, places, slimmer, type Listed, type Rule } from '../../tools/rules.mjs';

type Files = Record<string, string>;
const found = (files: Files) => places(new Map(Object.entries(files)));
const rules = (files: Files) => found(files).map(p => p.rule);
const there: Files = { 'src/ui/screen.ts': 'export const a = 1;', 'src/engine/kind.ts': 'export type K = 1;', 'src/core/rng.ts': 'export const r = 1;', 'src/kinds/tree/index.ts': 'export const t = 1;', 'src/kinds/tree/bark.wgsl': 'const b = 1;' };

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
    ['size', 'src/engine/g.ts', `export const a = '${'x'.repeat(MOST)}';`],
    ['size', 'src/engine/h.wgsl', 'x'.repeat(MOST + 1)],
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
    ['src/engine/b.ts', "const said = 'Date.now() localStorage Math.random()';"],
    ['src/engine/i.ts', `import { r } from '../core/rng'; // ${'x'.repeat(MOST)}`],
    ['src/engine/l.ts', `/** ${'x'.repeat(MOST)} */ export const a = 1;`],
    ['src/engine/k.ts', `let r: import('../core/rng${'x'.repeat(MOST)}').R;`],
    ['src/engine/j.wgsl', `// ${'x'.repeat(MOST)}\n${' '.repeat(MOST)}`],
    ['src/engine/generated/c.ts', `export const a = '${'x'.repeat(MOST)}';`],
  ])('%s', (file, text) => { expect(rules({ ...there, [file]: text })).toEqual([]); });
});

describe('the list only shrinks', () => {
  const clock: Listed = { rule: 'clock', key: 'engine/a.ts: Date.now' }, large = (size: number): Listed => ({ rule: 'size', key: 'engine/a.ts', size });
  it('names a second place of the same text as new, and a mended one', () => {
    expect(against([clock], [clock, clock]).fresh).toEqual([clock]);
    expect(against([clock], [])).toEqual({ fresh: [], mended: [clock] });
  });
  it('lets a large file shrink, not grow', () => {
    expect(against([large(50_000)], [large(49_000)])).toEqual({ fresh: [], mended: [] });
    expect(against([large(50_000)], [large(50_001)]).fresh).toHaveLength(1);
  });
  it('holds two files of one short name apart', () => {
    const list = [large(50_000), large(30_000)], now = [large(29_000), large(48_000)];
    expect(against(list, now)).toEqual({ fresh: [], mended: [] });
    expect(slimmer(list, now)).toEqual([large(48_000), large(29_000)]);
    expect(against(list, [large(31_000), large(48_000)]).fresh).toEqual([large(31_000)]);
  });
  it('keeps a place that moved with its folder', () => {
    const at = (dir: string) => found({ [`src/${dir}/gpu/a.ts`]: 'Date.now();' });
    expect(against(at('engine'), at('kinds/tree'))).toEqual({ fresh: [], mended: [] });
  });
});
it('every rule says what to do instead', () => { for (const text of Object.values(SAYS)) expect(text.split('. ').length).toBeGreaterThan(1); });
