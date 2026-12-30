import { posix } from 'node:path';
import { expect, it } from 'vitest';
import { barePage, places, read } from '../../../tools/checks/rules.mjs';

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

const OWN = /^src\/(?:core\/|engine\/(?:render\/(?:debug-picture|picture|volume|views|matter|waters)|simulate\/matter\/families)\/|engine\/render\/shaders\/(?:srgb|phase)\.wgsl$)/;
it('loads flat stellar band transport without opening the film stock catalogue', () => {
  const info = barePage(read('.'));
  expect(info.files).toContain('src/makers/cosmos/galaxy/spectrum/transport.ts');
  expect(info.files).not.toContain('src/makers/cosmos/galaxy/spectrum/film-device.ts');
});

it('opens the ground maker on demand while keeping to the flat shader, its views and the table of matter', () => {
  const files = read('.');
  const info = barePage(files);
  expect(info.violations).toEqual([]);
  expect(info.files.filter(s => s.endsWith('.wgsl') && !OWN.test(s))).toEqual([]);
  expect(info.files).toContain('src/session/workers/crew.worker.ts');
  expect(info.files).toContain('src/session/flight/travel.ts');
  expect(info.files).not.toContain('src/engine/renderer.ts');
  expect(info.files).not.toContain('src/engine/renderer-owner.ts');
  expect(files.get('src/session/workers/address.worker.ts')).toContain("import('./crew')");
});

it('opens the water pass late, by the same door as every other picture host', () => {
  const files = read('.'), pass = 'src/engine/render/waters/pass.gpu.ts';
  const door = /^  picture: \{ host: '(\w+)', open: async lease => \(await import\('([^']+)'\)\)\.\w+\(lease\) \},$/m;
  const doors = [...files].filter(([file]) => file.endsWith('/plug.ts')).flatMap(([file, text]) => { const found = door.exec(text); return found ? [{ host: found[1], opens: posix.join(posix.dirname(file), found[2]!) + '.ts' }] : []; });
  expect(doors).toContainEqual({ host: 'water', opens: pass });
  expect(doors.length).toBeGreaterThan(1);
  const others = [...files].filter(([file, text]) => file !== 'src/session/waters/plug.ts' && file.endsWith('.ts') && text.includes('waters/pass.gpu'));
  expect(others).toEqual([]);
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
  expect(info.files).toContain('src/engine/render/debug-picture/stars.ts');
  expect(info.files).toContain('src/universe/catalogue/index.ts');
  expect(info.files.filter(s => s.endsWith('.wgsl') && !OWN.test(s))).toEqual([]);
  expect(info.files).not.toContain('src/engine/renderer.ts');
  expect(info.files).not.toContain('src/engine/renderer-owner.ts');
  console.log('Bare source bytes including worker', info.bytes, 'files', info.files.length);
});
