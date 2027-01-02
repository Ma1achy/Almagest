import { expect, it, vi } from 'vitest';
import { existsSync } from 'node:fs';
import { join, posix } from 'node:path';
import ts from 'typescript';
import { filesOf, globFiles, patternOf, withFiles } from '../../../tools/cli/twin/file-patterns.mjs';
import { bundle } from '../../../tools/cli/twin/bundle.mjs';

const src = join(import.meta.dirname, '../../../src');
it('reads patterns as Vite does', () => {
  expect(patternOf('../a/{b,c}/f*.txt').test('../a/c/f12.txt')).toBe(true);
  expect(patternOf('../a/{b,c}/f*.txt').test('../a/d/f12.txt')).toBe(false);
  expect(patternOf('./*/x.ts').test('./a/b/x.ts')).toBe(false);
  expect(patternOf('../**/plug.ts').test('../a/b/plug.ts')).toBe(true);
  const folder = join(src, 'makers/built/space-works/design');
  const people = filesOf(folder, '../../made/records/{base,craft,instruments}/peoples/*.json');
  expect(people.length).toBeGreaterThan(0);
  expect(people.every(file => existsSync(join(folder, file)))).toBe(true);
  expect(new Set(people.map(file => file.split('/').at(-3)))).toEqual(new Set(['base', 'craft', 'instruments']));
});
it('writes each pattern as its files, at once or late', () => {
  const at = join(src, 'engine/render/film/halation.ts');
  expect(withFiles("const a = import.meta.glob<X>('../../../../data/halation/*.json', { import: 'default' });", at)).toMatch(/^const a = \(\{ "\.\.\/\.\.\/\.\.\/\.\.\/data\/halation\/.+\.json": async \(\) => JSON\.parse\(readTable\(/);
  expect(withFiles("const a = import.meta.glob('./halation.t*', { eager: true, import: 'x' });", at)).toBe('import * as file0 from "./halation.ts";const a = ({ "./halation.ts": file0["x"] });');
});
it('includes each world once and excludes the registry itself and omitted worlds', () => {
  const at = join(src, 'kinds/shared/registry/world.ts');
  const code = withFiles("const worlds = import.meta.glob(['../../*/*/world.ts', '../../life/animal/world.ts', '!./world.ts', '!../../life/red-deer/world.ts'], { eager: true });", at);
  expect(code.match(/from "\.\.\/\.\.\/life\/animal\/world\.ts"/g)).toHaveLength(1);
  expect(code).not.toContain('shared/registry/world.ts');
  expect(code).not.toContain('life/red-deer/world.ts');
});
it('takes a list of patterns and leaves out the ones marked so', () => {
  const at = join(src, 'kinds/shared/registry/world.ts'), read = patterns => Object.keys(Function('return ' + withFiles('import.meta.glob(' + JSON.stringify(patterns) + ')', at))());
  const all = read('../../*/*/world.ts'), some = read(['../../*/*/world.ts', '!./world.ts', '!../../life/red-deer/world.ts']);
  expect(all.filter(file => !some.includes(file))).toEqual(['../../life/red-deer/world.ts', '../../shared/registry/world.ts']);
  expect(() => withFiles("import.meta.glob(['./a.ts', name])", at)).toThrow('no plain text');
});
it('gives the twin the designs themselves, not the film\'s tables', async () => {
  const { designs } = await bundle("export { designs } from './src/makers/shared/records/design/designs';", {});
  expect(() => structuredClone(JSON.parse(JSON.stringify(designs())))).not.toThrow();
  const held = [designs()], seen = new Set(), late = [];
  while (held.length) { const x = held.pop(); if (typeof x === 'function' && /readTable/.test(String(x))) late.push(String(x)); if (x && typeof x === 'object' && !seen.has(x)) { seen.add(x); held.push(...x instanceof Map ? x.values() : Object.values(x)); } }
  expect(late).toEqual([]);
});

it('matches recursive registry patterns without calling the glob engine on unrelated paths', () => {
  const registry = 'src/session/plug/cards.ts';
  const tree = ts.createSourceFile(registry, "import.meta.glob(['/src/**/plug.ts', '/src/{one,two}/facts?.ts', '!/src/**/two/plug.ts'])", ts.ScriptTarget.Latest, true);
  const paths = [
    'src/plug.ts', 'src/one/plug.ts', 'src/two/plug.ts', 'src/one/facts1.ts', 'src/two/facts2.ts',
    'src/three/facts3.ts', 'src/.private/plug.ts',
    ...Array.from({ length: 500 }, (_, i) => 'src/data/table-' + i + '.json'),
  ];
  const matches = vi.spyOn(posix, 'matchesGlob');
  try {
    const result = globFiles(new Map(paths.map(file => [file, ''])), registry, tree.statements[0].expression);
    expect(result.paths).toEqual(['src/plug.ts', 'src/one/plug.ts', 'src/one/facts1.ts', 'src/two/facts2.ts']);
    expect(matches.mock.calls.length).toBeLessThan(2 * (paths.length - 500));
  } finally {
    matches.mockRestore();
  }
});
