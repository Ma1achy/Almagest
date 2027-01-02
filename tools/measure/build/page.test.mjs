import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import {
  formatBuildSummary,
  largestBuiltFiles,
  measurePageBuild,
  parsePeakMemoryBytes,
  timeInvocation,
} from './page.mjs';

const roots = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

it('builds the page in suite.yml through the build measurement script', () => {
  const workflow = readFileSync(resolve('.github/workflows/suite.yml'), 'utf8');
  expect(workflow).toContain('tools/measure/build/page.mjs');
  expect(workflow).not.toMatch(/-\s+run:\s+npx vite build\b/);
});

it('wraps the build command with /usr/bin/time -v on Linux and -l on macOS', () => {
  expect(timeInvocation(['node', 'vite.js', 'build'], 'linux')).toEqual({
    ok: true,
    value: { executable: '/usr/bin/time', args: ['-v', 'node', 'vite.js', 'build'] },
  });
  expect(timeInvocation(['node', 'vite.js', 'build'], 'darwin')).toEqual({
    ok: true,
    value: { executable: '/usr/bin/time', args: ['-l', 'node', 'vite.js', 'build'] },
  });
  expect(timeInvocation([], 'linux')).toEqual({ ok: false, error: { kind: 'empty-command' } });
  expect(timeInvocation(['node'], 'win32')).toEqual({
    ok: false,
    error: { kind: 'unsupported-platform', platform: 'win32' },
  });
});

it('parses peak memory from /usr/bin/time output on Linux and macOS', () => {
  const linuxLog = [
    '\tCommand being timed: "node vite.js build"',
    '\tUser time (seconds): 12.34',
    '\tMaximum resident set size (kbytes): 819200',
  ].join('\n');
  expect(parsePeakMemoryBytes(linuxLog, 'linux')).toEqual({ ok: true, value: 819200 * 1024 });

  const macLog = [
    '        0.04 real         0.01 user         0.01 sys',
    '            4194304  maximum resident set size',
  ].join('\n');
  expect(parsePeakMemoryBytes(macLog, 'darwin')).toEqual({ ok: true, value: 4194304 });

  expect(parsePeakMemoryBytes('no memory line here', 'linux')).toEqual({
    ok: false,
    error: { kind: 'missing-peak-memory', platform: 'linux' },
  });
});

it('returns the largest twenty built files sorted by descending byte size', () => {
  const root = mkdtempSync(join(tmpdir(), 'build-sizes-'));
  roots.push(root);
  mkdirSync(join(root, 'assets'), { recursive: true });
  for (let index = 1; index <= 25; index++) {
    writeFileSync(join(root, 'assets', `chunk-${String(index).padStart(2, '0')}.js`), Buffer.alloc(index * 100));
  }
  const listed = largestBuiltFiles(root, 20);
  expect(listed.ok).toBe(true);
  if (!listed.ok) return;
  expect(listed.value.fileCount).toBe(25);
  expect(listed.value.totalBytes).toBe(32500);
  expect(listed.value.files).toHaveLength(20);
  expect(listed.value.files[0]).toEqual({ path: 'assets/chunk-25.js', bytes: 2500 });
  expect(listed.value.files[19]).toEqual({ path: 'assets/chunk-06.js', bytes: 600 });

  const missing = largestBuiltFiles(join(root, 'absent'), 20);
  expect(missing.ok).toBe(false);
  if (!missing.ok) expect(missing.error.kind).toBe('missing-output');
});

it('measures peak memory and largest built files of a command end to end', async () => {
  const root = mkdtempSync(join(tmpdir(), 'build-measure-'));
  roots.push(root);
  const outDirectory = join(root, 'dist');
  const script = `
    import { mkdirSync, writeFileSync } from 'node:fs';
    mkdirSync(${JSON.stringify(join(outDirectory, 'assets'))}, { recursive: true });
    writeFileSync(${JSON.stringify(join(outDirectory, 'index.html'))}, '<!doctype html>');
    writeFileSync(${JSON.stringify(join(outDirectory, 'assets', 'main.js'))}, Buffer.alloc(4096));
  `;
  const result = await measurePageBuild({
    command: [process.execPath, '--input-type=module', '-e', script],
    outDirectory,
    echo: false,
  });
  expect(result.ok).toBe(true);
  if (!result.ok) return;
  expect(result.value.peakMemoryBytes).toBeGreaterThan(0);
  expect(result.value.fileCount).toBe(2);
  expect(result.value.files[0]).toEqual({ path: 'assets/main.js', bytes: 4096 });
  const summary = formatBuildSummary(result.value);
  expect(summary).toContain('Peak memory:');
  expect(summary).toContain('assets/main.js');
});

it('reports failure while preserving peak memory when the build exits non-zero', async () => {
  const root = mkdtempSync(join(tmpdir(), 'build-fail-'));
  roots.push(root);
  const result = await measurePageBuild({
    command: [process.execPath, '-e', 'process.exit(3)'],
    outDirectory: join(root, 'dist'),
    echo: false,
  });
  expect(result.ok).toBe(false);
  if (result.ok) return;
  expect(result.error.kind).toBe('build-failed');
  expect(result.error.exitCode).toBe(3);
  expect(result.error.peakMemoryBytes).toBeGreaterThan(0);
});
