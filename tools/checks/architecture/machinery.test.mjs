import { expect, it } from 'vitest';
import { entryPlaces, machineryPlaces } from './machinery.mjs';

const faults = (file, source) => machineryPlaces(new Map([[file, source]]));

it('rejects a second WGSL #import resolver and allows the single home', () => {
  const resolver = "export const load = s => s.replace(/^\\/\\/\\s*#import\\s+(.+)$/gm, () => '');";
  expect(faults('tools/measure/foo.mjs', resolver)).toEqual([
    expect.objectContaining({ rule: 'wgsl-import', line: 1 }),
  ]);
  expect(faults('src/engine/render/foo.ts', resolver)).toEqual([
    expect.objectContaining({ rule: 'wgsl-import', line: 1 }),
  ]);
  expect(faults('src/engine/render/gpu/wgsl-imports.mjs', resolver)).toEqual([]);
  expect(faults('tools/checks/dead/files.mjs', "text.replace(/\\/\\/(?!\\s*#import).*$/gm, '')")).toEqual([]);
});

it('rejects a second tidal shell rung solver and allows the single home', () => {
  const def = 'export function radialHalfPeriod(a: number) { return a; }';
  expect(faults('src/engine/render/drawn/sheets/shells/sim.ts', def)).toEqual([
    expect.objectContaining({ rule: 'shell-rungs', line: 1 }),
  ]);
  expect(faults('src/engine/render/drawn/shells.ts', def)).toEqual([]);
});

it('rejects a second IEEE 802.3 CRC-32 polynomial in src and allows the single home', () => {
  expect(faults('src/ui/picture/zip.ts', 'const poly = 0xedb88320;')).toEqual([
    expect.objectContaining({ rule: 'crc32', line: 1 }),
  ]);
  expect(faults('src/names/saving/bytes.ts', 'const poly = 0x04c11db7;')).toEqual([
    expect.objectContaining({ rule: 'crc32', line: 1 }),
  ]);
  expect(faults('src/core/math/crc32.ts', 'const a = 0xedb88320; const b = 0x04c11db7;')).toEqual([]);
});

it('rejects raw WebAssembly loading outside src/core/loading/wasm.ts', () => {
  expect(faults('src/kinds/cosmos/black-hole/core.ts', 'await WebAssembly.instantiate(bytes);')).toEqual([
    expect.objectContaining({ rule: 'wasm-load', line: 1 }),
  ]);
  expect(faults('src/universe/kernels.ts', 'new WebAssembly.Module(bytes);')).toEqual([
    expect.objectContaining({ rule: 'wasm-load', line: 1 }),
  ]);
  expect(faults('src/core/loading/wasm.ts', 'await WebAssembly.instantiate(bytes);')).toEqual([]);
});

it('rejects raw new Worker() outside spawn / workerCrew / supplyWorkers', () => {
  expect(faults('src/engine/sound/stage.ts', 'const w = new Worker(new URL("./a.worker.ts", import.meta.url));')).toEqual([
    expect.objectContaining({ rule: 'raw-worker', line: 1 }),
  ]);
  expect(faults('src/engine/sound/stage.ts', 'const w = spawn("a", () => new Worker(new URL("./a.worker.ts", import.meta.url)), () => {});')).toEqual([]);
  expect(faults('src/session/workers/crew.ts', 'supplyWorkers(() => new Worker(new URL("./c.worker.ts", import.meta.url)));')).toEqual([]);
});

it('rejects inline Map FIFO eviction outside src/core/memory/cache.ts', () => {
  expect(faults('src/engine/run/fields/near.ts', 'if (m.size > 4) m.delete(m.keys().next().value!);')).toEqual([
    expect.objectContaining({ rule: 'inline-cache', line: 1 }),
  ]);
  expect(faults('src/core/memory/cache.ts', 'const oldest = map.keys().next();')).toEqual([]);
});

it('rejects extra PNG encoders, tools/cli importing tools/studies, and duplicate distance formatters', () => {
  expect(faults('tools/measure/observe/png.ts', 'const sig = [137, 80, 78, 71, 13, 10, 26, 10];')).toEqual([
    expect.objectContaining({ rule: 'png-writer', line: 1 }),
  ]);
  expect(faults('tools/cli/png.mjs', 'const sig = [137, 80, 78, 71, 13, 10, 26, 10];')).toEqual([]);
  expect(faults('src/names/picture/png.ts', 'const sig = [137, 80, 78, 71, 13, 10, 26, 10];')).toEqual([]);
  expect(faults('tools/cli/inspect/compare.mjs', "await server.ssrLoadModule('/tools/studies/drawn/files.ts');")).toEqual([
    expect.objectContaining({ rule: 'cli-studies', line: 1 }),
  ]);
  expect(faults('tools/cli/inspect/compare.mjs', "import { readPng } from '../png.mjs';")).toEqual([]);
  expect(faults('src/app/views/page.dev.ts', "const L = [[1e9, 'Gpc'], [1e6, 'Mpc'], [1e3, 'kpc']];")).toEqual([
    expect.objectContaining({ rule: 'distance-format', line: 1 }),
  ]);
  expect(faults('src/ui/signs/say.ts', "const L = [[1e9, 'Gpc'], [1e6, 'Mpc'], [1e3, 'kpc']];")).toEqual([]);
});

it('rejects inline new WebAssembly.Instance(new WebAssembly.Module(...)) in unit tests outside helpers/wasm.ts', () => {
  const raw = 'const c = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;';
  expect(faults('tests/unit/kinds/land/weather/pages.test.ts', raw)).toEqual([
    expect.objectContaining({ rule: 'test-wasm', line: 1 }),
  ]);
  expect(faults('tests/unit/helpers/wasm.ts', raw)).toEqual([]);
});

it('rejects a worker that stands behind a top-level await and allows one that listens first', () => {
  const waits = ['src/a/late.ts', 'export const table = await load();'], by = ['src/a/by.ts', "import { table } from './late';"];
  const found = source => entryPlaces(new Map([['src/a/b.worker.ts', source], by, waits]));
  expect(found("import { x } from './by';\nself.onmessage = () => x;")).toEqual([expect.objectContaining({ rule: 'deaf-worker', what: 'waits for src/a/late.ts' })]);
  expect(found("import type { x } from './by';\nself.onmessage = async () => { await import('./by'); };")).toEqual([]);
});

it('rejects a build configuration that reaches import.meta.glob and allows a type from the same file', () => {
  const glob = ['src/a/cards.ts', "export const cards = import.meta.glob<Card>('./*.ts', { eager: true });"];
  const found = source => entryPlaces(new Map([['vite.config.ts', "import { x } from './src/a/by';"], ['src/a/by.ts', source], glob]));
  expect(found("import { cards } from './cards';")).toEqual([expect.objectContaining({ rule: 'page-only-config', file: 'vite.config.ts', what: 'reaches src/a/cards.ts' })]);
  expect(found("import type { Card } from './cards';")).toEqual([]);
});
