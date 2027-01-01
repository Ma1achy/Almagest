import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { checkSoftwareAdapter, findLavapipeIcd, findShell, guarded, realAdapter, softwareDriver, softwareLaunch, verifySoftwareAdapter, withLlvm } from '../../../../../tools/cli/browser/soft-browser.mjs';

const build = (store: string, name: string, lib?: string) => { const d = join(store, name, 'chrome-mac'); mkdirSync(d, { recursive: true }); writeFileSync(join(d, 'headless_shell'), ''); if (lib) writeFileSync(join(d, lib), ''); return join(d, 'headless_shell'); };
const place = () => mkdtempSync(join(tmpdir(), 'browsers-'));
it('knows a real adapter in the browser\'s own log, by the line that was seen', () => {
  expect(realAdapter('I0000 00:00:1798084297.254590 62791334 environment.cc:564] Selected adapter: Apple M3 Pro, arch=metal-3, vendor=apple, backend=Metal, adapterType=Integrated GPU')).toContain('Apple M3 Pro');
  expect(realAdapter('Selected adapter: SwiftShader Device, adapterType=CPU')).toBeNull();
  expect(realAdapter('Selected adapter: llvmpipe (LLVM 17.0.6, 256 bits), vendor=mesa, adapterType=CPU')).toBeNull();
  expect(realAdapter('Selected adapter: lavapipe, vendor=mesa')).toBeNull();
  expect(realAdapter('nothing')).toBeNull();
});
it('takes the newest headless shell, or the one that is named', () => {
  const s = place(); build(s, 'chromium_headless_shell-999'); const b = build(s, 'chromium_headless_shell-1194'); mkdirSync(join(s, 'chromium-1200')); expect(findShell({ PLAYWRIGHT_BROWSERS_PATH: s })).toBe(b);
  const own = build(place(), 'x'); expect(findShell({ PLAYWRIGHT_BROWSERS_PATH: s, SOFT_CHROME: own })).toBe(own);
});
it('lays the stronger SwiftShader of a machine beside a copy of the shell, once, and leaves other machines as they are', () => {
  const s = place(), shell = build(s, 'chromium_headless_shell-1', 'libvk_swiftshader.so'), library = join(s, 'llvm.so'), store = place();
  expect(withLlvm(shell, library, store)).toBe(shell);
  writeFileSync(library, 'llvm');
  const own = withLlvm(shell, library, store);
  expect(readFileSync(join(own, '../libvk_swiftshader.so'), 'utf8')).toBe('llvm');
  expect(readFileSync(join(shell, '../libvk_swiftshader.so'), 'utf8')).toBe('');
  expect(withLlvm(shell, library, store)).toBe(own);
});
it('refuses where there is none, and a browser that opens the chip by itself, also inside an app bundle', () => {
  expect(() => findShell({ PLAYWRIGHT_BROWSERS_PATH: place() })).toThrow('No headless shell');
  const s = place(); build(s, 'chromium_headless_shell-1', 'liboptimization_guide_internal.dylib'); expect(() => findShell({ PLAYWRIGHT_BROWSERS_PATH: s })).toThrow('opens the graphics chip');
  const app = join(place(), 'Some.app/Contents'); mkdirSync(join(app, 'MacOS'), { recursive: true }); mkdirSync(join(app, 'Frameworks')); writeFileSync(join(app, 'MacOS/browser'), ''); writeFileSync(join(app, 'Frameworks/liboptimization_guide_internal.dylib'), ''); expect(() => findShell({ SOFT_CHROME: join(app, 'MacOS/browser') })).toThrow('opens the graphics chip');
});
it('is what the software tools start', () => { for (const f of ['checks/wgsl/validate', 'checks/wgsl/chrome', 'cli/session/hand-page', 'cli/session/page']) expect(readFileSync(`tools/${f}.mjs`, 'utf8'), f).toMatch(/(soft|open|chip)Browser/); });
it('hears what the started program writes, a real adapter too, and hands on its arguments', () => {
  const dir = place(), shell = join(dir, "it's a shell"); writeFileSync(shell, '#!/bin/sh\necho "I0000 environment.cc:564] Selected adapter: Apple M3 Pro, backend=Metal, adapterType=Integrated GPU" >&2\necho "$1|$2"\n'); chmodSync(shell, 0o755);
  const g = guarded(shell, dir), lines: string[] = [], ear = g.watch(l => lines.push(l)); expect(ear.heard()).toBe(false);
  expect(execFileSync(g.run, ['a b', 'c'], { encoding: 'utf8' })).toBe('a b|c\n'); expect(ear.heard()).toBe(true); ear.end();
  expect(lines[0]).toBe('soft-browser: listening'); expect(lines.map(realAdapter).filter(Boolean)).toEqual(['Apple M3 Pro, backend=Metal, adapterType=Integrated GPU']);
});
it('opens the chip only where the guard lets a job start', () => {
  const go = (env: Record<string, string>) => { const e = { ...process.env, ...env }; if (!env.GPU_STOP_FILE) delete e.GPU_STOP_FILE; return spawnSync(process.execPath, ['--input-type=module', '-e', `import { chipBrowser } from ${JSON.stringify(new URL('../../../../../tools/cli/browser/soft-browser.mjs', import.meta.url).href)}; await chipBrowser({ name: () => 'chromium', launch: async () => { console.log('LAUNCHED'); process.exit(0); } });`], { env: e, encoding: 'utf8' }); };
  const s = place(), shell = build(s, 'x'), stop = join(s, 'stop'); expect(go({ SOFT_CHROME: shell }).status).toBe(86);
  writeFileSync(stop, 'lost'); const held = go({ SOFT_CHROME: shell, GPU_STOP_FILE: stop }); expect(held.status).toBe(86); expect(held.stdout).not.toContain('LAUNCHED'); expect(go({ SOFT_CHROME: shell, GPU_STOP_FILE: join(s, 'none') }).stdout).toContain('LAUNCHED');
});

it('chooses swiftshader or lavapipe, points lavapipe at Mesa Vulkan ICD without --disable-gpu, and names launch faults', () => {
  expect(softwareDriver(undefined, {})).toEqual({ ok: true, value: 'swiftshader' });
  expect(softwareDriver(undefined, { SOFT_DRIVER: 'lavapipe' })).toEqual({ ok: true, value: 'lavapipe' });
  expect(softwareDriver('vulkan', {})).toMatchObject({ ok: false, error: { kind: 'unknown-driver', driver: 'vulkan' } });

  const icd = '/usr/share/vulkan/icd.d/lvp_icd.x86_64.json';
  const lvp = softwareLaunch('lavapipe', { platform: 'linux', env: { PATH: '/usr/bin' }, exists: p => p === icd });
  expect(lvp.ok).toBe(true);
  if (lvp.ok) {
    expect(lvp.value.args).toContain('--use-vulkan=native');
    expect(lvp.value.args).toContain('--use-webgpu-adapter=default');
    expect(lvp.value.args).toContain('--enable-features=Vulkan');
    expect(lvp.value.args).toContain('--enable-unsafe-webgpu');
    expect(lvp.value.args).toContain('--ignore-gpu-blocklist');
    expect(lvp.value.args).not.toContain('--disable-gpu');
    expect(lvp.value.args).not.toContain('--use-webgpu-adapter=swiftshader');
    expect(lvp.value.ignoreDefaultArgs).toContain('--enable-unsafe-swiftshader');
    expect(lvp.value.env?.VK_DRIVER_FILES).toBe(icd);
    expect(lvp.value.env?.VK_ICD_FILENAMES).toBe(icd);
  }
  const sw = softwareLaunch('swiftshader', { platform: 'linux', env: {} });
  expect(sw.ok).toBe(true);
  if (sw.ok) {
    expect(sw.value.args).toContain('--disable-gpu');
    expect(sw.value.args).toContain('--use-vulkan=swiftshader');
    expect(sw.value.args).toContain('--use-webgpu-adapter=swiftshader');
  }
  expect(softwareLaunch('lavapipe', { platform: 'darwin', env: {}, exists: () => true })).toMatchObject({ ok: false, error: { kind: 'unsupported-platform' } });
  expect(findLavapipeIcd({}, () => false)).toMatchObject({ ok: false, error: { kind: 'missing-icd' } });
  expect(findLavapipeIcd({ VK_DRIVER_FILES: '/no/such/lvp.json' }, () => false)).toMatchObject({ ok: false, error: { kind: 'missing-icd' } });
});

it('fails with a named fault when the WebGPU adapter is missing or does not match the requested software driver', async () => {
  expect(checkSoftwareAdapter('swiftshader', 'google swiftshader')).toMatchObject({ ok: true, value: { driver: 'swiftshader', adapter: 'google swiftshader' } });
  expect(checkSoftwareAdapter('lavapipe', 'mesa software')).toMatchObject({ ok: true, value: { driver: 'lavapipe', adapter: 'mesa software' } });
  expect(checkSoftwareAdapter('lavapipe', { vendor: 'mesa', architecture: '', device: '', description: 'llvmpipe (LLVM 17.0.6, 256 bits)', isFallbackAdapter: true })).toMatchObject({ ok: true, value: { driver: 'lavapipe' } });
  expect(checkSoftwareAdapter('lavapipe', { vendor: 'mesa', architecture: '', device: '', description: '', isFallbackAdapter: true })).toMatchObject({ ok: true, value: { driver: 'lavapipe', adapter: 'mesa' } });

  expect(checkSoftwareAdapter('lavapipe', 'google swiftshader')).toMatchObject({ ok: false, error: { kind: 'wrong-adapter', driver: 'lavapipe', adapter: 'google swiftshader' } });
  expect(checkSoftwareAdapter('swiftshader', 'mesa llvmpipe')).toMatchObject({ ok: false, error: { kind: 'wrong-adapter', driver: 'swiftshader', adapter: 'mesa llvmpipe' } });
  expect(checkSoftwareAdapter('lavapipe', { vendor: 'intel', architecture: 'gen-12', device: 'Mesa Intel(R) UHD', description: 'Mesa Intel(R) UHD Graphics', isFallbackAdapter: false })).toMatchObject({ ok: false, error: { kind: 'wrong-adapter', driver: 'lavapipe' } });
  expect(checkSoftwareAdapter('lavapipe', 'none')).toMatchObject({ ok: false, error: { kind: 'no-adapter', driver: 'lavapipe', adapter: 'none' } });

  let closed = false;
  const fakeBrowser = {
    newPage: async () => ({
      route: async () => {},
      goto: async () => {},
      evaluate: async () => ({ vendor: 'google', architecture: 'swiftshader', device: '', description: 'SwiftShader Device', isFallbackAdapter: true }),
      close: async () => { closed = true; },
    }),
  } as unknown as Parameters<typeof verifySoftwareAdapter>[0];
  const checked = await verifySoftwareAdapter(fakeBrowser, 'lavapipe');
  expect(closed).toBe(true);
  expect(checked).toMatchObject({ ok: false, error: { kind: 'wrong-adapter', driver: 'lavapipe', adapter: 'google swiftshader SwiftShader Device' } });
});
