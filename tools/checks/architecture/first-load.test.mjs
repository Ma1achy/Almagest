import { expect, it } from 'vitest';
import { against, firstLoad, kept, openedAtOnce } from './first-load.mjs';

const module = (file, bytes, by) => ({ file, bytes, by });

it('names what came into the first load, with its weight and who asked for it, and what left it', () => {
  const found = against(['src/a.ts', 'src/b.ts'], [module('src/a.ts', 10, null), module('src/c.ts', 2900, 'src/a.ts')]);
  expect(found).toEqual({ came: ['src/c.ts, 2900 bytes, asked for by src/a.ts'], left: ['src/b.ts'] });
});
it('puts the files of a glob that is opened at once in its place, and leaves a later one alone', () => {
  const files = () => ['../b/card.ts', 'a/card.ts'];
  expect(openedAtOnce("const all = import.meta.glob<Card>('../**/card.ts', { eager: true, import: 'default' });", '.', files))
    .toBe('import { default as atOnce0 } from "../b/card.ts"; import { default as atOnce1 } from "./a/card.ts";const all = ({"../b/card.ts": atOnce0, "./a/card.ts": atOnce1});');
  const later = "import.meta.glob<Card>('../**/card.ts', { import: 'default' })";
  expect(openedAtOnce(later, '.', files)).toBe(later);
});
it('loads before the first picture only what the list names, and the list names none that has left', async () => {
  const { came, left } = against(kept(), (await firstLoad('.')).modules);
  // source: OURS. What no visitor needs before the first picture is loaded later; what is needed is listed by `node tools/checks/architecture/first-load.mjs --write`
  expect(came).toEqual([]);
  expect(left).toEqual([]);
}, 120_000);
