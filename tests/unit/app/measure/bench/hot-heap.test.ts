/** A .hot file's frame allocates nothing: each is run 1000 times after a warm start and the heap compared, in a node of its own. */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { DRIVERS } from './drivers';

// source: a frame not optimised yet makes a number of 16 bytes for each it writes, and on a busy machine the compiler's own thread ends after the measuring: it compiles in turn here.
/** Bytes a frame that pass: less than one number, which takes 16. The heap is handed out in pages of 8,192, so one page over 1000 frames is the measurement's own. */
const MOST = 12;
const root = join(import.meta.dirname, '../../../../..'), dir = mkdtempSync(join(tmpdir(), 'hot-')), child = join(dir, 'run.mjs');
const run = (which: string): Record<string, number> => {
  const out = execFileSync(process.execPath, ['--expose-gc', '--max-semi-space-size=512', '--no-concurrent-recompilation', child, which], { encoding: 'utf8', maxBuffer: 2 ** 26 });
  return JSON.parse(out.slice(out.lastIndexOf('\nHEAP ') + 6));
};

beforeAll(async () => {
  await build({ entryPoints: [join(import.meta.dirname, 'run.ts')], outfile: child, bundle: true, format: 'esm', platform: 'node', target: 'node22', logLevel: 'silent',
    loader: { '.wgsl': 'text' }, alias: { '@engine': join(root, 'src') } });
}, 120000);
afterAll(() => rmSync(dir, { recursive: true, force: true }));

it('has a driver for every .hot file, and no other', () => {
  const hot = readdirSync(join(root, 'src'), { recursive: true, encoding: 'utf8' }).filter(f => f.includes('.hot.')).map(f => `src/${f}`);
  expect(Object.keys(DRIVERS).sort()).toEqual(hot.sort());
});

it('catches a planted leak and planted garbage, and passes a frame that makes nothing', () => {
  const found = run('planted');
  expect(found.clean).toBeLessThan(MOST);
  expect(found.leak).toBeGreaterThan(MOST);
  expect(found.garbage).toBeGreaterThan(MOST);
});

it('finds every .hot frame making nothing', () => {
  for (const [file, bytes] of Object.entries(run('drivers'))) expect(bytes ?? Infinity, `${file}: bytes a frame`).toBeLessThan(MOST);
}, 300000);
