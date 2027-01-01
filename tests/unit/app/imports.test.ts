import { posix } from 'node:path';
import { expect, it } from 'vitest';
import { barePage, places, read } from '../../../tools/checks/rules.mjs';
import motion from '../../../src/engine/render/motion/plug';
import { picturesOf } from '../../../src/session/plug/pictures';
import waters from '../../../src/session/waters/plug';

it.each([
  "import '../engine/renderer'",
  "export * from '../engine/renderer-owner'",
  "void import('@engine/engine/renderer')",
  "import source from '../engine/shaders/scene.wgsl?raw'",
  "import data from '../generated/stpsf.json'",
  "import table from '../../data/parts/catalogue.json'",
  "import '/src/makers/cosmos/galaxy/spectrum/film-device'",
  "import '../../data/devices/imax'",
  "void import(part)",
])('rejects a photographic dependency through a worker and re-export — %s', code => {
  const files = new Map([
    ['src/app/main.ts', "new Worker(new URL('./job.ts', import.meta.url))"],
    ['src/app/job.ts', "export * from './part.js'"],
    ['src/app/part.ts', '\n' + code],
    ['src/engine/renderer.ts', ''],
  ]);
  expect(places(files).filter(p => p.rule === 'bare')).toMatchObject([{ file: 'src/app/part.ts', line: 2 }]);
});

it('follows scripts in the page itself', () => {
  const page = '<script type="module" src="/src/engine/renderer.ts"></script>';
  expect(barePage(new Map([['index.html', page]])).violations).toMatchObject([{ file: 'index.html', line: 1 }]);
});

it('loads flat stellar band transport without opening the film stock catalogue', () => {
  const info = barePage(read('.'));
  expect(info.files).toContain('src/makers/cosmos/galaxy/spectrum/transport.ts');
  expect(info.firstFiles).not.toContain('src/makers/cosmos/galaxy/spectrum/film-device.ts');
});

it('keeps deferred dependencies in the full graph and out of the first load', () => {
  const main = 'src/app/main.ts', deferred = 'src/app/deferred.ts', shared = 'src/app/shared.ts';
  const files = new Map([[main, "import './shared'; void import('./deferred');"], [deferred, "import './shared';"], [shared, '']]);
  const result = barePage(files);
  expect(result.firstFiles).toEqual([main, shared]);
  expect(result.files).toEqual([deferred, main, shared]);
});

it('loads the world pressure control with the tools', () => {
  const info = barePage(read('.'));
  expect(info.files).toContain('src/session/inquiry/world-view.dev.ts');
  expect(info.firstFiles).not.toContain('src/session/inquiry/world-view.dev.ts');
});

it('opens the ground maker on demand while keeping to the flat shader, its views and the table of matter', () => {
  const files = read('.');
  const info = barePage(files);
  expect(info.violations).toEqual([]);
  expect(info.files).toContain('src/session/workers/crew.worker.ts');
  expect(info.files).toContain('src/session/flight/travel.ts');
  expect(info.files).not.toContain('src/engine/renderer.ts');
  expect(info.files).not.toContain('src/engine/renderer-owner.ts');
  expect(files.get('src/session/workers/address.worker.ts')).toContain("import('./crew')");
});

it('opens the water pass late, by the same door as every other picture host', () => {
  const files = read('.'), entry = 'src/app/main.ts';
  const pass = 'src/engine/render/waters/pass.gpu.ts', card = 'src/session/waters/plug.ts';
  const path = posix.relative(posix.dirname(entry), pass).slice(0, -3);
  expect(picturesOf([motion, waters], { seed: 1, how: undefined }).map(part => part.host)).toEqual(['body', 'water']);
  expect(files.get(card)).toMatch(/import\(['"]\.\.\/\.\.\/engine\/render\/waters\/pass\.gpu['"]\)/);
  const others = [...files].filter(([file, text]) => file !== card && file.endsWith('.ts') && text.includes('waters/pass.gpu'));
  expect(others).toEqual([]);
  const planted = new Map([[entry, `import '${path}';`], [pass, '']]);
  expect(barePage(planted).violations.map(v => v.key)).toEqual([entry + ': loads ' + pass]);
});

it('counts each live file once and ignores erased types', () => {
  const entry = "import type { A } from '../engine/renderer'; import './core'; export * from './core';",
    core = "import { type A } from '../engine/renderer'; const letter = 'µ';";
  const info = barePage(new Map([['src/app/main.ts', entry], ['src/app/core.ts', core], ['src/engine/renderer.ts', '']]));
  expect(info.violations).toEqual([]);
  expect(info.bytes).toBe(Buffer.byteLength(entry + core));
});

it('treats matter family shaders as plain maker text while still rejecting other shaders', () => {
  const ok = barePage(new Map([
    ['src/app/main.ts', "import '../engine/simulate/matter/families/sample';"],
    ['src/engine/simulate/matter/families/sample.ts', "import code from './sample.wgsl?raw'; export const text = code;"],
    ['src/engine/simulate/matter/families/sample.wgsl', 'fn sample() {}'],
  ]));
  expect(ok.violations).toEqual([]);
  const bad = barePage(new Map([
    ['src/app/main.ts', "import '../engine/simulate/matter/other';"],
    ['src/engine/simulate/matter/other.ts', "import code from './other.wgsl?raw'; export const text = code;"],
    ['src/engine/simulate/matter/other.wgsl', 'fn other() {}'],
  ]));
  expect(bad.violations.map(v => v.key)).toEqual(['src/engine/simulate/matter/other.ts: loads src/engine/simulate/matter/other.wgsl']);
});

it('reaches the real flat host and worker from the standalone page without photographic guests', () => {
  const files = read('.');
  const info = barePage(files);
  expect(info.violations).toEqual([]);
  expect(info.files).toContain('index.html');
  expect(info.files).toContain('src/session/workers/address.worker.ts');
  expect(info.files).toContain('src/session/frames.ts');
  expect(info.files).not.toContain('src/kinds/index.ts');
  expect(info.files).toContain('src/engine/render/debug-picture/points/stars.ts');
  expect(info.files).toContain('src/universe/catalogue/index.ts');
  expect(info.files).not.toContain('src/engine/renderer.ts');
  expect(info.files).not.toContain('src/engine/renderer-owner.ts');
  console.log('Bare source bytes including worker', info.bytes, 'files', info.files.length);
});

it('lets a plug open its shader on demand, and refuses the same shader in the first load or a worker', () => {
  const page = (main: string) => barePage(new Map([
    ['src/app/main.ts', main], ['src/kinds/a/picture.gpu.ts', "import code from './a.wgsl?raw'; export const text = code;"], ['src/kinds/a/a.wgsl', 'fn a() {}'],
    ['src/app/job.ts', "import '../kinds/a/picture.gpu';"],
  ])).violations.map(v => v.key);
  const refused = ['src/kinds/a/picture.gpu.ts: loads src/kinds/a/a.wgsl'];
  expect(page("void import('../kinds/a/picture.gpu');")).toEqual([]);
  expect(page("import '../kinds/a/picture.gpu';")).toEqual(refused);
  expect(page("void import('../kinds/a/picture.gpu'); import '../kinds/a/picture.gpu';")).toEqual(refused);
  expect(page("new Worker(new URL('./job.ts', import.meta.url));")).toEqual(refused);
});
