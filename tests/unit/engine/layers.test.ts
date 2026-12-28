import { readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import { places, read, SAYS } from '../../../tools/checks/rules.mjs';

it('keeps each engine subject and its tests in the same four groups', () => {
  for (const root of ['src/engine', 'tests/unit/engine']) {
    const groups = readdirSync(root, { withFileTypes: true }).filter(entry => entry.isDirectory());
    expect(groups.map(entry => entry.name).sort(), root).toEqual(['render', 'run', 'simulate', 'sound']);
  }
});

function crossings(file: string, source: string) {
  const files = new Map([
    ['src/engine/run/jobs/build.gpu.ts', ''],
    ['src/engine/run/time.ts', ''],
    ['src/engine/simulate/motion.ts', ''],
    ['src/engine/sound/hear.ts', ''],
    ['src/engine/render/frame.ts', ''],
    ['src/engine/render/colour.wgsl', ''],
    ['src/makers/field.gpu.ts', ''],
    ['src/engine/' + file, '\n' + source],
  ]);
  return places(files).filter(place => place.rule === 'engine-layer');
}

it.each([
  ['run/work.ts', "import type { Move } from '../simulate/motion'"],
  ['simulate/body.ts', "export * from '../sound/hear'"],
  ['sound/room.ts', "void import('../render/frame.js')"],
  ['simulate/body.ts', "type Picture = import('@engine/engine/render/frame').Picture"],
  ['simulate/body.ts', "new URL('/src/engine/render/frame.ts', import.meta.url)"],
  ['simulate/body.ts', "import.meta.glob('../render/*.ts')"],
  ['simulate/body.wgsl', '// #import ../render/colour.wgsl'],
  ['simulate/body.ts', "import type { Build } from '../run/jobs/build.gpu'"],
  ['simulate/body.ts', "import '../../makers/field.gpu.ts?raw'"],
])('rejects an upward or device dependency in %s through %s', (file, source) => {
  expect(crossings(file, source)).toMatchObject([{ file: 'src/engine/' + file, line: 2 }]);
  expect(SAYS['engine-layer']).toMatch(/pass .* in|move .* down/i);
});

it.each([
  ['run/work.ts', "import './time'"],
  ['simulate/body.ts', "import '../run/time'"],
  ['sound/room.ts', "export * from '../simulate/motion'"],
  ['render/sky.ts', "import '../sound/hear'"],
  ['render/sky.ts', "import '../run/jobs/build.gpu'"],
])('allows %s to use its own group and those below it through %s', (file, source) => {
  expect(crossings(file, source)).toEqual([]);
});

it('keeps the engine free of upward and simulation device imports', () => {
  const sources = new Map([...read('.')].filter(([path]) => path.startsWith('src/engine/') || path.endsWith('.gpu.ts')));
  expect(places(sources).filter(place => place.rule === 'engine-layer')).toEqual([]);
});
