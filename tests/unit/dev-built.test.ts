/**
 * A .dev file is on the published page and not in its first load: the app is built, and the workbench is opened from the built files.
 * The build takes minutes: BUILT=<a folder that `vite build --manifest` wrote> reads that one instead.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, expect, it } from 'vitest';

interface Chunk { file: string; isDynamicEntry?: boolean; imports?: string[] }
const root = join(import.meta.dirname, '../..'), WORKBENCH = /(^|\/|_)workbench\.dev[-.]/;
let dist = process.env.BUILT ?? '', made = '', manifest: Record<string, Chunk>;

beforeAll(() => {
  if (!dist) {
    dist = made = mkdtempSync(join(tmpdir(), 'built-'));
    execFileSync(process.execPath, ['--max-old-space-size=8192', join(root, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', dist, '--emptyOutDir', '--manifest'], { cwd: root, stdio: 'ignore' });
  }
  manifest = JSON.parse(readFileSync(join(dist, '.vite/manifest.json'), 'utf8'));
}, 3600000);
afterAll(() => { if (made) rmSync(made, { recursive: true, force: true }); });

/** What a page loads before it is asked for anything: the entry and all that it imports at once. */
function first(entry: string, seen = new Set<string>()) {
  if (seen.has(entry)) return seen;
  seen.add(entry);
  for (const next of manifest[entry]!.imports ?? []) first(next, seen);
  return seen;
}

/** The chunk of the workbench, under whatever key the build gave it. */
const workbench = () => Object.keys(manifest).find(name => WORKBENCH.test(name))!;

it('is in the build, and in no page\'s first load', () => {
  expect(manifest[workbench()]?.isDynamicEntry).toBe(true);
  for (const page of Object.keys(manifest).filter(name => name.endsWith('.html'))) expect([...first(page)], page).not.toContain(workbench());
});

/**
 * In a node of its own, which loads the built file as it is. The file imports what the page has already loaded, the page's own script among it,
 * so the page here is one that takes every call and answers with more of the same.
 */
const OPEN = `
  const more = () => new Proxy(function () {}, { get: (_, key) => key === Symbol.toPrimitive ? () => '' : key === Symbol.iterator ? function* () {} : key === 'then' ? undefined : key === 'length' ? 0 : more(),
    apply: () => more(), construct: () => more(), set: () => true });
  const heard = [], window = new Proxy({ addEventListener: type => heard.push(type) }, { get: (own, key) => key in own ? own[key] : more(), set: () => true });
  for (const [name, value] of Object.entries({ window, document: more(), navigator: { userAgent: '', hardwareConcurrency: 4, language: 'en' }, location: { search: '', hash: '', pathname: '/', href: 'http://page/', origin: 'http://page', protocol: 'http:', hostname: 'page' },
    localStorage: more(), matchMedia: more(), requestAnimationFrame: () => 0, addEventListener: () => {}, innerWidth: 800, innerHeight: 600, devicePixelRatio: 1, ImageData: more(), Image: more(), Worker: more(), ResizeObserver: more(), MutationObserver: more(), OffscreenCanvas: more(), HTMLElement: more(), history: more(), cancelAnimationFrame: () => {}, dispatchEvent: () => true })) Object.defineProperty(globalThis, name, { configurable: true, value });
  process.on('uncaughtException', () => {});
  process.on('unhandledRejection', () => {});
  const chunk = await import(process.argv[1]);
  const found = Object.values(chunk).flatMap(x => x && typeof x === 'object' ? Object.entries(x) : []).find(([name]) => name === 'workbench'), open = found[1];
  const session = { renderer: { bare: true }, uncapped: false, showAgain() {} };
  heard.length = 0;
  const answer = await open(session, { digicam: { menu: null } }, { session }, {}, () => null).command({ action: 'uncapped' });
  process.stdout.write('TOLD ' + JSON.stringify({ answer, uncapped: session.uncapped, heard }));
  process.exit(0);
`;

it('opens from the built files and takes a command', () => {
  const file = pathToFileURL(join(dist, manifest[workbench()]!.file)).href;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', OPEN, file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const told = JSON.parse(out.slice(out.lastIndexOf('TOLD ') + 5)) as { answer: unknown; uncapped: boolean; heard: string[] };
  expect(told.answer).toEqual({ mode: 'bare' });
  expect(told.uncapped).toBe(true);
  expect(told.heard).toContain('keydown');
}, 120000);
