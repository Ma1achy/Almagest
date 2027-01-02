import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { compare } from '../../../../tools/cli/inspect/join-check.mjs';
import { cardStartup, transports } from '../../../../tools/measure/proof/startup.mjs';
import { testsOf } from '../../../../tools/checks/dead/readers.mjs';

it('locates the eager card import without needing a working command line', async () => {
  const root = await mkdtemp(join(process.cwd(), '.card-start-'));
  try {
    await mkdir(join(root, 'src'));
    await writeFile(join(root, 'src/plug.ts'), `import './late';\nexport default { id: 'planted' };`);
    expect(await cardStartup(root)).toMatchObject({ state: 'failed', faults: [{ kind: 'card-runtime-import', file: 'src/plug.ts', line: 1 }] });
  } finally { await rm(root, { recursive: true }); }
});

it('checks CLI help and the MCP handshake without opening a visit', () => {
  expect(transports(process.cwd())).toMatchObject({ cliVerbs: expect.any(Number), mcpTools: expect.any(Number), faults: [] });
});

it('selects tests of transitive readers and distinguishes changed type failures', () => {
  const files = new Map(Object.entries({
    'src/cloud.ts': '', 'src/roof.ts': `import './cloud';`,
    'tests/unit/roof.test.ts': `import '../../src/roof';`, 'tests/unit/unrelated.test.ts': '',
  }));
  expect(testsOf(files, ['src/cloud.ts'])).toEqual(['tests/unit/roof.test.ts']);
  const prior = { state: 'failed', transcript: 'src/cloud.ts(3,1): error TS2322: wrong cloud\n' };
  const after = { state: 'failed', transcript: 'src/cloud.ts(5,1): error TS2322: wrong cloud\nsrc/roof.ts(8,1): error TS2322: wrong roof' };
  expect(compare(prior, after, 'check types')).toMatchObject({ state: 'new failure',
    fresh: ['src/roof.ts: error TS2322: wrong roof'], existing: ['src/cloud.ts: error TS2322: wrong cloud'] });
});
