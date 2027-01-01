import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { expect, it, vi } from 'vitest';
import { onlyLostTouch, reportOf, rowsIn, runPart } from './run.mjs';

const passed = name => ({ name, status: 'passed', assertionResults: [{ status: 'passed' }] });

// source: suite/config.mjs, which leaves out what has ended and runs one file alone where it is asked to
const CONFIG = `import { readFileSync } from 'node:fs';\nimport { basename } from 'node:path';\nconst only = process.env.SUITE_ONLY;\nexport default { server: { fs: { strict: false } }, test: { pool: 'forks', ...(only ? { include: [basename(only)] } : {}), exclude: JSON.parse(readFileSync(process.env.SUITE_LEFT_OUT, 'utf8')) } };\n`;

it('tells which file was running when its process died', () => {
  const text = [{ begun: 'a' }, { begun: 'b' }, { ended: passed('a') }, { begun: 'c' }, { ended: passed('c') }].map(row => JSON.stringify(row)).join('\n');
  expect(rowsIn(text)).toEqual({ ended: [passed('a'), passed('c')], running: ['b'] });
  expect(reportOf([passed('a')], ['b'])).toMatchObject({ success: false, numTotalTests: 1, numFailedTestSuites: 1, testResults: [{ name: 'a' }, { name: 'b', status: 'failed' }] });
});

it('takes a run for good whose runner only lost touch with a busy worker, and no other', () => {
  const report = { success: true }, lost = 'Timeout calling "onTaskUpdate"';
  expect(onlyLostTouch(report, `Vitest caught 1 unhandled error\n${lost}`)).toBe(true);
  expect(onlyLostTouch(report, `Vitest caught 2 unhandled errors\n${lost}`)).toBe(false);
  expect(onlyLostTouch({ success: false }, `Vitest caught 1 unhandled error\n${lost}`)).toBe(false);
});

it('runs the other files to their end when a process dies, and keeps what they gave', async () => {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), 'deaths-'))), file = (name, text) => { writeFileSync(join(cwd, name), text); };
  const vitest = JSON.stringify(pathToFileURL(createRequire(import.meta.url).resolve('vitest/package.json')).href.replace('package.json', 'dist/index.js')), test = body => `import { it } from ${vitest};\nit('runs', async () => { ${body} });\n`;
  const said = vi.spyOn(console, 'log').mockImplementation(() => {});
  try {
    for (const name of ['a', 'c', 'd', 'e']) file(name + '.test.mjs', test(''));
    file('b.test.mjs', test('process.abort();'));
    file('config.mjs', `import { readFileSync } from 'node:fs';\nexport default { server: { fs: { strict: false } }, test: { pool: 'forks', exclude: JSON.parse(readFileSync(process.env.SUITE_LEFT_OUT, 'utf8')) } };\n`);
    expect(await runPart(['--config', 'config.mjs', '--maxWorkers=1', '--minWorkers=1'], cwd)).toBe(1);
    const { testResults } = JSON.parse(readFileSync(join(cwd, 'result.json'), 'utf8'));
    expect(Object.fromEntries(testResults.map(({ name, status }) => [basename(name), status]))).toEqual({ 'a.test.mjs': 'passed', 'b.test.mjs': 'failed', 'c.test.mjs': 'passed', 'd.test.mjs': 'passed', 'e.test.mjs': 'passed' });
    expect(said.mock.calls.flat().join('\n')).toContain('FAIL  b.test.mjs > the process that ran this file died');
  } finally { said.mockRestore(); rmSync(cwd, { recursive: true }); }
}, 120_000);

it('blames only the file that dies by itself when a process takes others with it', async () => {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), 'deaths-'))), file = (name, text) => { writeFileSync(join(cwd, name), text); };
  const vitest = JSON.stringify(pathToFileURL(createRequire(import.meta.url).resolve('vitest/package.json')).href.replace('package.json', 'dist/index.js')), test = body => `import { it } from ${vitest};\nit('runs', async () => { ${body} });\n`;
  const said = vi.spyOn(console, 'log').mockImplementation(() => {});
  try {
    for (const name of ['a', 'c', 'd']) file(name + '.test.mjs', test('await new Promise(done => setTimeout(done, 4000));'));
    file('b.test.mjs', test('await new Promise(done => setTimeout(done, 1500)); process.abort();'));
    file('e.test.mjs', test(''));
    file('config.mjs', CONFIG);
    expect(await runPart(['--config', 'config.mjs', '--maxWorkers=4', '--minWorkers=4'], cwd)).toBe(1);
    const { testResults } = JSON.parse(readFileSync(join(cwd, 'result.json'), 'utf8'));
    expect(Object.fromEntries(testResults.map(({ name, status }) => [basename(name), status]))).toEqual({ 'a.test.mjs': 'passed', 'b.test.mjs': 'failed', 'c.test.mjs': 'passed', 'd.test.mjs': 'passed', 'e.test.mjs': 'passed' });
    const fails = said.mock.calls.flat().filter(line => line.includes('the process that ran this file died'));
    expect(fails).toEqual([' FAIL  b.test.mjs > the process that ran this file died']);
    expect(said.mock.calls.flat().join('\n')).toContain('ran beside others; it runs by itself now');
  } finally { said.mockRestore(); rmSync(cwd, { recursive: true }); }
}, 120_000);

it('is red and blames no file when a process dies that none of its files kills alone', async () => {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), 'deaths-'))), file = (name, text) => { writeFileSync(join(cwd, name), text); };
  const vitest = JSON.stringify(pathToFileURL(createRequire(import.meta.url).resolve('vitest/package.json')).href.replace('package.json', 'dist/index.js'));
  const said = vi.spyOn(console, 'log').mockImplementation(() => {});
  try {
    file('a.test.mjs', `import { it } from ${vitest};\nit('runs', async () => { await new Promise(done => setTimeout(done, 4000)); });\n`);
    file('b.test.mjs', `import { it } from ${vitest};\nit('runs', async () => { if (process.env.SUITE_ONLY) return; await new Promise(done => setTimeout(done, 1500)); process.abort(); });\n`);
    file('c.test.mjs', `import { it } from ${vitest};\nit('runs', () => {});\n`);
    writeFileSync(join(cwd, 'config.mjs'), CONFIG);
    expect(await runPart(['--config', 'config.mjs', '--maxWorkers=2', '--minWorkers=2'], cwd)).toBe(1);
    const report = JSON.parse(readFileSync(join(cwd, 'result.json'), 'utf8')), lines = said.mock.calls.flat();
    expect(report.success).toBe(false);
    expect(report.testResults.map(({ status }) => status)).toEqual(['passed', 'passed', 'passed']);
    expect(lines.filter(line => line.includes('FAIL'))).toEqual([]);
    expect(lines.filter(line => /^A process died while .*a\.test\.mjs.* ran together; none dies alone\.$/.test(line))).toHaveLength(1);
  } finally { said.mockRestore(); rmSync(cwd, { recursive: true }); }
}, 120_000);
