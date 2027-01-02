import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import {
  BUILD_RECORD_FILE,
  ENV_BUILT,
  ENV_BUILT_COMMIT,
  choosePageSource,
  pageSays,
  serveBuiltFolder,
  verifyBuiltFolder,
} from './built.mjs';
import { start } from './driver.mjs';
import { releaseVisit } from './release.mjs';
import { failure } from '../answer.mjs';
import { published } from '../remote.mjs';
import { profileBare } from '../profile/cpu.mjs';
import { routeCosts } from '../profile/bench.mjs';
import { shader } from '../inspect/shader.mjs';
import { parse } from '../../../src/ui/verbs.mjs';
import { livePage, pageWords } from '../../../src/ui/agent/verbs.dev.mjs';
import { asksForTools } from '../../../src/app/visit';
import { pictureMode } from '../../../src/app/picture/mode';
import { fileList } from '../../build/page/file-list';
import viteConfig from '../../../vite.config';

const dirs = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function fakeBuiltDir(record, withIndex = true) {
  const dir = mkdtempSync(join(tmpdir(), 'built-dir-'));
  dirs.push(dir);
  if (withIndex) writeFileSync(join(dir, 'index.html'), '<!doctype html><html><body>ok</body></html>');
  if (record !== undefined) {
    writeFileSync(join(dir, BUILD_RECORD_FILE), typeof record === 'string' ? record : JSON.stringify(record));
  }
  return dir;
}

it('chooses between the built static folder and Vite by flag, environment word and page option', () => {
  expect(choosePageSource({}, {})).toEqual({ mode: 'vite' });
  expect(choosePageSource({ built: './dist' }, {})).toEqual({ mode: 'built-dir', dir: resolve('./dist') });
  expect(choosePageSource({}, { [ENV_BUILT]: './from-env' })).toEqual({ mode: 'built-dir', dir: resolve('./from-env') });
  expect(choosePageSource({ built: './from-flag' }, { [ENV_BUILT]: './from-env' })).toEqual({ mode: 'built-dir', dir: resolve('./from-flag') });
  expect(choosePageSource({ page: 'local' }, { [ENV_BUILT]: './from-env' })).toEqual({ mode: 'vite' });
  expect(choosePageSource({ page: 'live' }, { [ENV_BUILT]: './from-env' })).toEqual({ mode: 'remote', target: livePage });
  expect(choosePageSource({ page: 'built' }, {})).toEqual({ mode: 'built-local' });
  expect(choosePageSource({}, { ALMAGEST_PAGE: 'built' })).toEqual({ mode: 'built-local' });
  expect(choosePageSource({}, {}, { screen: true })).toEqual({ mode: 'built-local' });
  expect(choosePageSource({ built: './dist' }, {}, { screen: true })).toEqual({ mode: 'built-dir', dir: resolve('./dist') });
  expect(() => choosePageSource({ built: './dist', page: 'live' }, {})).toThrow('Use --built alone or with --page bare');

  expect(parse(['open', '--on', 'chip', '--built', 'dist']).flags).toMatchObject({ on: 'chip', built: 'dist' });
  expect(parse(['look', '--built', 'dist']).flags).toMatchObject({ on: 'soft', built: 'dist' });
  expect(() => parse(['open', '--on', 'twin', '--built', 'dist'])).toThrow('Use --built with --on soft, chip or screen');
  expect(pageWords(parse(['where', '--built', 'dist']))).toEqual(['where']);
});

it('says which page it opened before anything is timed on it', () => {
  expect(pageSays(choosePageSource({}, {}), {})).toContain("developers' page");
  expect(pageSays(choosePageSource({ page: 'built' }, {}), { build: { commit: 'a1b2c3d4e5f6a1b2', dirty: true } })).toBe('Opened the built page, commit a1b2c3d4e5f6 and changes');
});

it('refuses a built folder whose commit differs or lacks a valid build record, and serves a matching one', async () => {
  const wanted = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2';
  const other = '9999999999999999999999999999999999999999';

  const mismatchDir = fakeBuiltDir({ mode: 'build', commit: other, dirty: false });
  const mismatch = verifyBuiltFolder(mismatchDir, { commit: wanted });
  expect(mismatch.ok).toBe(false);
  expect(mismatch.error.kind).toBe('commit-mismatch');
  expect(mismatch.error.message).toContain(other.slice(0, 12));
  expect(mismatch.error.message).toContain(wanted.slice(0, 12));
  await expect(serveBuiltFolder(mismatchDir, { commit: wanted })).rejects.toMatchObject({
    kind: 'commit-mismatch',
    status: 2,
  });

  const missingDir = join(tmpdir(), 'almagest-absent-' + process.pid);
  expect(verifyBuiltFolder(missingDir, { commit: wanted })).toMatchObject({ ok: false, error: { kind: 'missing-dir' } });

  const noIndexDir = fakeBuiltDir({ mode: 'build', commit: wanted, dirty: false }, false);
  expect(verifyBuiltFolder(noIndexDir, { commit: wanted })).toMatchObject({ ok: false, error: { kind: 'missing-index' } });

  const missingRecordDir = fakeBuiltDir(undefined);
  expect(verifyBuiltFolder(missingRecordDir, { commit: wanted })).toMatchObject({ ok: false, error: { kind: 'missing-build-record' } });

  const badRecordDir = fakeBuiltDir({ mode: 'build', commit: null, dirty: null });
  expect(verifyBuiltFolder(badRecordDir, { commit: wanted })).toMatchObject({ ok: false, error: { kind: 'invalid-build-record' } });

  const corruptRecordDir = fakeBuiltDir('{not json');
  expect(verifyBuiltFolder(corruptRecordDir, { commit: wanted })).toMatchObject({ ok: false, error: { kind: 'invalid-build-record' } });

  const matchingDir = fakeBuiltDir({ mode: 'build', commit: wanted, dirty: false });
  expect(verifyBuiltFolder(matchingDir, { env: { [ENV_BUILT_COMMIT]: wanted } })).toMatchObject({
    ok: true,
    value: { commit: wanted, dirty: false },
  });
  const running = await serveBuiltFolder(matchingDir, { readHead: () => ({ ok: true, value: wanted }) });
  try {
    expect(running.built).toBe(true);
    expect(running.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/);
  } finally {
    await running.close();
  }
});

it('offers tools on a built page when ?tools=1 is asked and answers dev-only verbs with named failures', async () => {
  expect(asksForTools(new URLSearchParams('tools=1'), false)).toBe(true);
  expect(asksForTools(new URLSearchParams(''), false)).toBe(false);
  expect(pictureMode(new URLSearchParams('tools=1&uncapped=1'), false).uncapped).toBe(true);
  expect(pictureMode(new URLSearchParams('uncapped=1'), false).uncapped).toBe(false);
  const mainSource = readFileSync(resolve('src/app/main.ts'), 'utf8');
  expect(mainSource).toContain('if (asksForTools(query)) window.almagest =');
  expect(mainSource).not.toContain('if (import.meta.env.DEV) window.almagest =');

  const urls = [];
  const fakePage = {
    on() {},
    async goto(url) { urls.push(url); },
    url: () => urls.at(-1) ?? 'http://127.0.0.1:1/',
    async waitForFunction() {},
    async evaluate(_, words) { return !!words && { at: { build: 'published 0.1.0 abc' }, value: {} }; },
  };
  await published(fakePage, 'http://127.0.0.1:1/', { seed: '5' }, () => {}, { tools: true });
  expect(urls).toEqual(['http://127.0.0.1:1/index.html?menu=0&seed=5&tools=1']);

  for (const verb of [['profile', 'cpu'], ['profile', 'load'], ['profile', 'hot']]) {
    await expect(profileBare({ built: true, profiled: {} }, parse(verb))).rejects.toMatchObject({
      kind: 'dev-server-only',
      status: 2,
    });
  }
  await expect(shader({ built: true }, 'chip', ['list'], {})).rejects.toMatchObject({
    kind: 'missing-tool',
    status: 2,
  });
  await expect(start(parse(['compare', 'HEAD~1', 'HEAD', 'meadow', '--built', 'dist']))).rejects.toMatchObject({
    kind: 'unsupported-with-built',
    status: 2,
  });
  const release = releaseVisit({
    waitForFunction: async () => undefined,
    evaluate: async () => ({ build: 'published', pictureFrame: 1, settings: { view: 'none', widthPx: 320, heightPx: 200 } }),
  }, 1000);
  await expect(release({ name: 'frame', args: [], flags: {} })).rejects.toMatchObject({
    kind: 'missing-tool',
    status: 2,
  });
  const reply = failure(['profile', 'cpu'], Object.assign(Error('needs dev'), { status: 2, kind: 'dev-server-only' }));
  expect(reply).toMatchObject({ ok: false, kind: 'dev-server-only', status: 2 });

  const benchBuilt = await routeCosts({
    built: true,
    profiled: {},
    info: { url: 'http://127.0.0.1:1/' },
    run: async () => ({ readings: [1], build: 'published 0.1.0 abc1234' }),
  }, { name: 'bench', args: ['galaxy'], flags: {} });
  expect(benchBuilt.build).toBe('published 0.1.0 abc1234');
});

it('emits build-source.json during build and uploads the built page once in suite.yml', () => {
  const commit = 'abcdef0123456789abcdef0123456789abcdef01';
  const plugin = fileList({ mode: 'build', commit, dirty: false });
  const emitted = [];
  const buildStart = typeof plugin.buildStart === 'function' ? plugin.buildStart : plugin.buildStart.handler;
  buildStart.call({ emitFile(file) { emitted.push(file); }, error(message) { throw Error(message); } });
  const recordFile = emitted.find(file => file.fileName === BUILD_RECORD_FILE);
  expect(recordFile).toBeDefined();
  expect(JSON.parse(recordFile.source)).toEqual({ mode: 'build', commit, dirty: false });

  const configured = viteConfig({ command: 'build', mode: 'production' });
  expect(configured.build?.outDir).toBe('dist');

  const suite = readFileSync(resolve('.github/workflows/suite.yml'), 'utf8');
  expect(suite).toContain('tools/measure/build/page.mjs');
  expect(suite).toContain('name: ${{ steps.named.outputs.name }}');
  expect(suite).toContain("steps.named.outcome == 'success'");
  expect(suite).not.toContain('npx vite build');
});
