import { expect, it } from 'vitest';
import { oldImports, oldSources, read } from '../../tools/rules.mjs';

const faults = (files: Map<string, string>) => oldImports(files, ['src/main.ts', 'src/engine/renderer.ts', 'src/engine/volume/shaders/dust-knots.wgsl']);

it('keeps shared laws out of the snapshot and refuses to bless a new path to an old host', () => {
  const files = new Map([
    ['src/main.ts', "import './engine/renderer'"],
    ['src/engine/renderer.ts', "import './law'"],
    ['src/engine/law.ts', ''],
    ['src/app/bare.ts', ''],
    ['src/tool.ts', ''],
  ]);
  const table = ['file\tclass', 'src/main.ts\told', 'src/engine/renderer.ts\told',
    'src/engine/law.ts\tlaw', 'src/app/bare.ts\tnew', 'src/tool.ts\told'].join('\n');
  const { snapshot, missing } = oldSources(files, table);
  expect(missing).toEqual([]);
  expect(snapshot.sort()).toEqual(['src/engine/renderer.ts', 'src/main.ts', 'src/tool.ts']);
  files.set('src/engine/law.ts', "import './renderer'");
  expect(oldSources(files, table).missing).toContain('src/engine/renderer.ts');
  expect(oldImports(files, snapshot)).toMatchObject([{ file: 'src/engine/law.ts' }]);
});

it('rejects even type-only paths from the bare page through a plug to an old host', () => {
  const files = new Map([
    ['src/main.ts', "import './engine/renderer';"],
    ['src/engine/renderer.ts', 'export interface Old {}'],
    ['src/app/bare.ts', "import.meta.glob('../**/plug.ts', { eager: true });"],
    ['src/kinds/test/plug.ts', "export type { Record } from './record';"],
    ['src/kinds/test/record.ts', "export type Record = import('@engine/engine/renderer').Old;"],
  ]);
  expect(faults(files)).toMatchObject([{ file: 'src/kinds/test/record.ts', what: expect.stringContaining('Bare page') }]);
  files.set('src/kinds/test/record.ts', 'export interface Record {}');
  expect(faults(files)).toEqual([]);
});

it('checks shared laws and shader includes even outside the bare page', () => {
  const files = new Map([
    ['src/main.ts', ''],
    ['src/engine/volume/shaders/dust-knots.wgsl', ''],
    ['src/engine/camera/shaders/telescope.wgsl', '// #import ../../volume/shaders/dust-knots.wgsl'],
  ]);
  expect(faults(files)).toMatchObject([{ file: 'src/engine/camera/shaders/telescope.wgsl' }]);
});

it.each([
  "import type { Old } from '../engine/renderer'",
  "export { draw } from '../engine/renderer.js'",
  "void import('/src/engine/renderer')",
  "new URL('../engine/renderer.ts', import.meta.url)",
])('checks the worker even after the old entry points are gone — %s', code => {
  const files = new Map([
    ['src/app/bare.ts', "new Worker(new URL('./picture.worker.ts', import.meta.url))"],
    ['src/app/picture.worker.ts', '\n' + code],
    ['src/engine/renderer.ts', ''],
  ]);
  expect(faults(files)).toMatchObject([{ file: 'src/app/picture.worker.ts', line: 2, what: expect.stringContaining('Bare page') }]);
});

it('keeps every shared source file independent of the old hosts', () => {
  expect(oldImports(read(process.cwd())).map(f => f.key)).toEqual([]);
});
