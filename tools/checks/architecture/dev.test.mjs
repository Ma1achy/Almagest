import { expect, it } from 'vitest';
import { against, places } from '../rules.mjs';

const faults = (main, files) => places(new Map([
  ['src/app/main.ts', main],
  ['src/app/probe.dev.ts', 'export const probe = 1;'],
  ...Object.entries(files).map(([name, text]) => ['src/app/' + name, text]),
])).filter(row => row.rule === 'dev' || row.rule === 'dev-only');

it.each([
  "import './probe.dev';",
  "export { probe } from './probe.dev';",
  "import.meta.glob('./*.dev.ts', { eager: true });",
])('rejects an eager page tool through %s', code => {
  expect(faults(code, {})).toMatchObject([{ rule: 'dev', file: 'src/app/main.ts' }]);
});

it('follows the tool through re-exports, lazy imports, cycles and files with another suffix', () => {
  const found = faults("import('./probe.dev'); import type { Tick } from './tick';", {
    'probe.dev.ts': "export * from './log';",
    'log.ts': "import('./read.gpu');",
    'read.gpu.ts': "import './tick';",
    'tick.ts': "import './log';",
  });
  expect(found.map(({ rule, file }) => [rule, file])).toEqual([
    ['dev-only', 'src/app/log.ts'], ['dev-only', 'src/app/tick.ts'],
  ]);
  expect(against(found.slice(0, 1), found).fresh).toEqual(found.slice(1));
});

it('lets a file that only tools reach load a tool at once, and stops it when a visitor reaches it too', () => {
  const files = { 'probe.dev.ts': "import './read.gpu'; export const probe = 1;", 'read.gpu.ts': "import './sum.dev'; navigator.gpu;", 'sum.dev.ts': '' };
  expect(faults("import('./probe.dev');", files)).toEqual([]);
  expect(faults("import('./probe.dev'); import('./read.gpu');", files)).toMatchObject([{ rule: 'dev' }]);
});

it('allows a shared visitor path and erased tool types, including a glob with exclusions', () => {
  expect(faults("import type { Probe } from './probe.dev'; import('./probe.dev'); import.meta.glob(['./*.ts', '!./*.dev.ts'], { eager: true });", {
    'probe.dev.ts': "import './shared';",
    'shared.ts': "import('./common');",
    'common.ts': '',
    'unused.mjs': '',
  })).toEqual([]);
});

it('checks JavaScript tools and their consumers too', () => {
  expect(faults("import './page.mjs';", {
    'page.mjs': "import './tool.dev.mjs';",
    'tool.dev.mjs': "import './helper.mjs';",
    'helper.mjs': '',
  })).toMatchObject([{ rule: 'dev', file: 'src/app/page.mjs' }, { rule: 'dev-only', file: 'src/app/helper.mjs' }]);
});
