import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { findShell, guarded, realAdapter } from '../../tools/soft-browser.mjs';

const build = (store: string, name: string, lib?: string) => { const d = join(store, name, 'chrome-mac'); mkdirSync(d, { recursive: true }); writeFileSync(join(d, 'headless_shell'), ''); if (lib) writeFileSync(join(d, lib), ''); return join(d, 'headless_shell'); };
const place = () => mkdtempSync(join(tmpdir(), 'browsers-'));
it('knows a real adapter in the browser\'s own log, by the line that was seen', () => {
  expect(realAdapter('I0000 00:00:1798084297.254590 62791334 environment.cc:564] Selected adapter: Apple M3 Pro, arch=metal-3, vendor=apple, backend=Metal, adapterType=Integrated GPU')).toContain('Apple M3 Pro');
  expect(realAdapter('Selected adapter: SwiftShader Device, adapterType=CPU')).toBeNull(); expect(realAdapter('nothing')).toBeNull();
});
it('takes the newest headless shell, or the one that is named', () => {
  const s = place(); build(s, 'chromium_headless_shell-999'); const b = build(s, 'chromium_headless_shell-1194'); mkdirSync(join(s, 'chromium-1200')); expect(findShell({ PLAYWRIGHT_BROWSERS_PATH: s })).toBe(b);
  const own = build(place(), 'x'); expect(findShell({ PLAYWRIGHT_BROWSERS_PATH: s, SOFT_CHROME: own })).toBe(own);
});
it('refuses where there is none, and a browser that opens the chip by itself, also inside an app bundle', () => {
  expect(() => findShell({ PLAYWRIGHT_BROWSERS_PATH: place() })).toThrow('No headless shell');
  const s = place(); build(s, 'chromium_headless_shell-1', 'liboptimization_guide_internal.dylib'); expect(() => findShell({ PLAYWRIGHT_BROWSERS_PATH: s })).toThrow('opens the graphics chip');
  const app = join(place(), 'Some.app/Contents'); mkdirSync(join(app, 'MacOS'), { recursive: true }); mkdirSync(join(app, 'Frameworks')); writeFileSync(join(app, 'MacOS/browser'), ''); writeFileSync(join(app, 'Frameworks/liboptimization_guide_internal.dylib'), ''); expect(() => findShell({ SOFT_CHROME: join(app, 'MacOS/browser') })).toThrow('opens the graphics chip');
});
it('is what the software tools start', () => { for (const f of ['compile-wgsl', 'validate-wgsl', 'closure-cache/soft', 'body/capture', 'measure/bench']) expect(readFileSync(`tools/${f}.mjs`, 'utf8'), f).toMatch(/(soft|open|chip)Browser/); });
it('hears what the started program writes, a real adapter too, and hands on its arguments', () => {
  const dir = place(), shell = join(dir, "it's a shell"); writeFileSync(shell, '#!/bin/sh\necho "I0000 environment.cc:564] Selected adapter: Apple M3 Pro, backend=Metal, adapterType=Integrated GPU" >&2\necho "$1|$2"\n'); chmodSync(shell, 0o755);
  const g = guarded(shell, dir), lines: string[] = [], ear = g.watch(l => lines.push(l)); expect(ear.heard()).toBe(false);
  expect(execFileSync(g.run, ['a b', 'c'], { encoding: 'utf8' })).toBe('a b|c\n'); expect(ear.heard()).toBe(true); ear.end();
  expect(lines[0]).toBe('soft-browser: listening'); expect(lines.map(realAdapter).filter(Boolean)).toEqual(['Apple M3 Pro, backend=Metal, adapterType=Integrated GPU']);
});
it('nothing else starts a browser', () => {
  // The first engine's tools (outside this folder) go to legacy with it and start Playwright's own build; they are not looked at here.
  const starts = /\.(launch|launchServer|launchPersistentContext|connectOverCDP)\(|(chromium|webkit|firefox)\.connect\(|channel:\s*(['"](chrome|msedge|chromium)|process)|Google Chrome|--headless|pw-browsers|puppeteer|selenium|sync_playwright/, own = ['tools/soft-browser.mjs', 'tests/unit/soft-browser.test.ts'];
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '--', '.'], { encoding: 'utf8', maxBuffer: 1e8 }).split('\n').filter(f => /\.(m?[jt]sx?|cjs|py|sh|json)$/.test(f) && !own.includes(f) && !f.endsWith('package-lock.json') && existsSync(f) && statSync(f).size < 1e6);
  expect(files.length).toBeGreaterThan(500); for (const l of ["await chromium.launch()", "b = (phone ? webkit : chromium).launch({", "use: { channel: 'chrome' }", "spawn('/Applications/Google Chrome.app')", 'with sync_playwright() as p:']) expect(l).toMatch(starts);
  const bad = files.flatMap(f => readFileSync(f, 'utf8').split('\n').flatMap((l, i) => starts.test(l) && !/\bTr\.launch\(/.test(l) ? [`${f}:${i + 1}: ${l.trim().slice(0, 100)}`] : []));
  expect(bad, 'use softBrowser, chipBrowser or openBrowser of tools/soft-browser.mjs').toEqual([]);
});
it('opens the chip only where the guard lets a job start', () => {
  const go = (env: Record<string, string>) => { const e = { ...process.env, ...env }; if (!env.GPU_STOP_FILE) delete e.GPU_STOP_FILE; return spawnSync(process.execPath, ['--input-type=module', '-e', `import { chipBrowser } from ${JSON.stringify(new URL('../../tools/soft-browser.mjs', import.meta.url).href)}; await chipBrowser({ name: () => 'chromium', launch: async () => { console.log('LAUNCHED'); process.exit(0); } });`], { env: e, encoding: 'utf8' }); };
  const s = place(), shell = build(s, 'x'), stop = join(s, 'stop'); expect(go({ SOFT_CHROME: shell }).status).toBe(86);
  writeFileSync(stop, 'lost'); const held = go({ SOFT_CHROME: shell, GPU_STOP_FILE: stop }); expect(held.status).toBe(86); expect(held.stdout).not.toContain('LAUNCHED'); expect(go({ SOFT_CHROME: shell, GPU_STOP_FILE: join(s, 'none') }).stdout).toContain('LAUNCHED');
});
