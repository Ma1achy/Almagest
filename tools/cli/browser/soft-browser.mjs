// A browser that draws in software only. Installed Chrome opens the real graphics chip by itself after about three minutes, whatever
// adapter WebGPU is given (its on-device AI library does it), so software runs take Playwright's headless shell. Refuses any other
// adapter, any build with that library, and on macOS has the system refuse the chip to the whole browser. A real adapter named in the
// browser's log later on ends the process with code 86: do not try again.
//
// This file is the only place that starts a browser (tests/unit/engine/render/gpu/soft-browser.test.ts): softBrowser for the processor, chipBrowser for
// the real chip, which is the same headless shell, and is refused unless the guard's stop file is named and absent (gpu-safe/guard.mjs).
import { chmodSync, copyFileSync, cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { spawn } from 'node:child_process';
import { freePort } from './free-port.mjs';
import { mayStart } from '../gpu-safe/guard.mjs';

export const STOPPED = 86;
export const SOFTWARE_DRIVERS = ['swiftshader', 'lavapipe'];
// source: Ubuntu 24.04 mesa-vulkan-drivers package file layout (/usr/share/vulkan/icd.d/lvp_icd*.json)
export const LAVAPIPE_ICDS = [
  '/usr/share/vulkan/icd.d/lvp_icd.x86_64.json',
  '/usr/share/vulkan/icd.d/lvp_icd.aarch64.json',
  '/usr/share/vulkan/icd.d/lvp_icd.json',
];
const COMMON_SOFT_ARGS = ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--disable-crash-reporter', '--enable-logging=stderr'];
const SOFT_ARGS = ['--disable-gpu', '--use-webgpu-adapter=swiftshader', '--enable-unsafe-swiftshader', ...COMMON_SOFT_ARGS];
// source: Chromium gpu/command_buffer/service/gpu_switches.cc (kUseVulkan="native"), gpu/vulkan/init/vulkan_factory.cc (Vulkan),
// gpu/vulkan/vulkan_surface.cc (--disable-vulkan-surface), gpu/config/gpu_preferences.h & webgpu_decoder_impl.cc (WebGPUAdapterName::kDefault, CanUseAdapter with --enable-unsafe-webgpu).
const LAVAPIPE_ARGS = [...COMMON_SOFT_ARGS, '--enable-features=Vulkan', '--use-vulkan=native', '--use-angle=vulkan', '--disable-vulkan-surface', '--use-webgpu-adapter=default'];
const PROFILE = '(version 1)(allow default)(deny iokit-open (iokit-user-client-class "AGXDeviceUserClient") (iokit-user-client-class "IOGPUDeviceUserClient") (iokit-user-client-class "IOAccelDevice2"))';
const files = dir => readdirSync(dir, { recursive: true }).map(f => join(dir, String(f)));
const verifiedAdapters = new WeakMap();

const faultError = fault => Object.assign(Error(fault.message), { kind: fault.kind, fault });

/** The chosen software driver: swiftshader (default) or lavapipe. */
export function softwareDriver(asked, env = process.env) {
  const driver = String(asked ?? env.SOFT_DRIVER ?? 'swiftshader').trim().toLowerCase();
  if (!SOFTWARE_DRIVERS.includes(driver)) {
    return { ok: false, error: { kind: 'unknown-driver', driver, message: `Unknown software driver '${driver}'. Choose ${SOFTWARE_DRIVERS.join(' or ')}` } };
  }
  return { ok: true, value: driver };
}

/** Mesa's lavapipe Vulkan ICD manifest file on Linux. */
export function findLavapipeIcd(env = process.env, exists = existsSync) {
  const given = env.VK_DRIVER_FILES || env.VK_ICD_FILENAMES;
  if (given) {
    const entries = given.split(':').filter(Boolean);
    if (entries.length && entries.every(entry => exists(entry))) return { ok: true, value: given };
    return { ok: false, error: { kind: 'missing-icd', tried: entries, message: `Vulkan ICD file does not exist: ${given}` } };
  }
  const found = LAVAPIPE_ICDS.find(path => exists(path));
  if (found) return { ok: true, value: found };
  return { ok: false, error: { kind: 'missing-icd', tried: [...LAVAPIPE_ICDS], message: `No Mesa lavapipe ICD found in ${LAVAPIPE_ICDS.join(', ')} (install mesa-vulkan-drivers or set VK_DRIVER_FILES)` } };
}

/** Launch arguments and environment for a software WebGPU driver. */
export function softwareLaunch(asked, { platform = process.platform, env = process.env, exists = existsSync, args = [] } = {}) {
  const resolved = softwareDriver(asked, env);
  if (!resolved.ok) return resolved;
  const driver = resolved.value;
  if (driver === 'swiftshader') {
    return {
      ok: true,
      value: {
        driver,
        args: [...SOFT_ARGS, ...(platform === 'linux' ? ['--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=swiftshader'] : []), ...args],
        ignoreDefaultArgs: [],
      },
    };
  }
  if (platform !== 'linux') {
    return { ok: false, error: { kind: 'unsupported-platform', driver, platform, message: `Software driver '${driver}' is only supported on Linux (running on ${platform})` } };
  }
  const icd = findLavapipeIcd(env, exists);
  if (!icd.ok) return icd;
  // source: Khronos Vulkan-Loader docs/LoaderInterfaceArchitecture.md: VK_DRIVER_FILES (>= 1.3.207) and VK_ICD_FILENAMES (older loaders).
  return {
    ok: true,
    value: {
      driver,
      args: [...LAVAPIPE_ARGS, ...args],
      // source: playwright-core chromiumSwitches.ts enables SwiftShader by default; drop it so lavapipe cannot silently fall back.
      ignoreDefaultArgs: ['--enable-unsafe-swiftshader'],
      env: { ...env, VK_DRIVER_FILES: icd.value, VK_ICD_FILENAMES: icd.value },
    },
  };
}

/** Checks that the WebGPU adapter actually reported by the browser matches the requested software driver. */
export function checkSoftwareAdapter(asked, found) {
  const resolved = softwareDriver(asked, {});
  if (!resolved.ok) return resolved;
  const driver = resolved.value;
  const info = typeof found === 'string' ? undefined : found;
  const adapter = (typeof found === 'string' ? found : [found?.vendor, found?.architecture, found?.device, found?.description].filter(Boolean).join(' ')).trim();
  if (!adapter || /^none$/i.test(adapter)) {
    return { ok: false, error: { kind: 'no-adapter', driver, adapter: 'none', message: `Asked for ${driver}, got no WebGPU adapter` } };
  }
  // source: Dawn src/dawn/gpu_info.json maps Vulkan VK_VENDOR_ID_MESA (0x10005) to vendor "mesa" and architecture "software" (or "llvmpipe").
  const matches = driver === 'swiftshader'
    ? /swiftshader/i.test(adapter)
    : !/swiftshader/i.test(adapter) && (/llvmpipe|lavapipe/i.test(adapter) || /\bmesa\b/i.test(adapter) && (/\bsoftware\b/i.test(adapter) || info?.isFallbackAdapter === true));
  if (!matches) {
    return { ok: false, error: { kind: 'wrong-adapter', driver, adapter, message: `Asked for ${driver}, got ${adapter}` } };
  }
  return { ok: true, value: { driver, adapter, ...(info ? { info } : {}) } };
}

/** The verified software adapter that drew with `browser`, if opened by `softBrowser`. */
export const softwareAdapterOf = browser => verifiedAdapters.get(browser);

/** The adapter a line of the browser's log names, if it is a real one. */
export function realAdapter(line) {
  const m = /Selected adapter: (.*)/.exec(line);
  return m && !/swiftshader|llvmpipe|lavapipe|adapterType=CPU/i.test(m[1]) ? m[1].trim() : null;
}
/** SOFT_CHROME, or the newest headless shell in Playwright's own folder. */
export function findShell(env = process.env, platform = process.platform) {
  const store = env.PLAYWRIGHT_BROWSERS_PATH || (platform === 'darwin' ? join(homedir(), 'Library/Caches/ms-playwright')
    : platform === 'win32' ? join(env.LOCALAPPDATA ?? join(homedir(), 'AppData/Local'), 'ms-playwright') : join(env.XDG_CACHE_HOME ?? join(homedir(), '.cache'), 'ms-playwright'));
  const cloud = '/opt/pw-browsers/chromium';
  let shell = env.SOFT_CHROME;
  const builds = shell || !existsSync(store) ? [] : readdirSync(store).filter(d => /^chromium_headless_shell-\d+$/.test(d)).sort((a, b) => +b.split('-')[1] - +a.split('-')[1]);
  for (const b of builds) if ((shell = files(join(store, b)).find(f => /^(headless_shell|chrome-headless-shell)(\.exe)?$/.test(basename(f)) && statSync(f).isFile()))) break;
  // Playwright's own Chromium on the cloud machines, which have no graphics chip.
  if (!shell && platform === 'linux' && existsSync(cloud)) shell = cloud;
  if (!shell || !existsSync(shell)) throw Error(`No headless shell ${shell ? `at ${shell}` : `in ${store}`} (set SOFT_CHROME); installed Chrome is not used, it opens the graphics chip`);
  // An app bundle keeps its libraries beside the program's folder.
  const bad = files(/^(.*?\.app)\//.exec(shell)?.[1] ?? dirname(shell)).find(f => /optimization_guide_internal/.test(f));
  if (bad) throw Error(`${shell} holds ${basename(bad)}: it opens the graphics chip by itself`);
  return shell;
}
// The cloud machines hold SwiftShader built with LLVM. Chromium's own runs out of 16 GB on the shader of sand, which LLVM builds in 10 s and 0.4 GB.
const LLVM = '/opt/swiftshader-llvm-fast/libvk_swiftshader.so', OWN = 'libvk_swiftshader.so';
/** `shell`, or a copy of it beside that library, where a machine has one: WebGPU takes the library that lies beside the program. */
export function withLlvm(shell, library = LLVM, store = tmpdir()) {
  const real = [shell + '.real', shell].find(existsSync), from = dirname(real);
  if (!existsSync(library) || !existsSync(join(from, OWN))) return shell;
  const { size, mtimeMs } = statSync(library), dir = join(store, `soft-shell-${basename(dirname(from))}-${size}-${Math.floor(mtimeMs)}`);
  if (!existsSync(dir)) {
    const made = mkdtempSync(join(store, 'soft-shell-making-'));
    cpSync(from, made, { recursive: true });
    copyFileSync(library, join(made, OWN));
    try { renameSync(made, dir); } catch (cause) { rmSync(made, { recursive: true, force: true }); if (!existsSync(dir)) throw cause; }
  }
  return join(dir, basename(real));
}
/** A copy of `shell` without its own SwiftShader. WebGPU prefers that library wherever it lies beside the program, whatever driver VK_DRIVER_FILES names. */
export function withoutSwiftShader(shell, store = tmpdir()) {
  const from = dirname(shell);
  if (!existsSync(join(from, OWN))) return shell;
  const made = mkdtempSync(join(store, 'soft-shell-bare-'));
  cpSync(from, made, { recursive: true, filter: file => !/^(libvk_swiftshader\.so|vk_swiftshader_icd\.json)$/.test(basename(file)) });
  process.once('exit', () => rmSync(made, { recursive: true, force: true }));
  return join(made, basename(shell));
}
/**
 * A script that starts `shell` with the chip refused (macOS) and all it says in a file. Playwright's own `logger` hands on nothing the
 * browser writes. `watch` gives each new line and stops the clock with `end`; `heard` says whether the file has been read at all.
 */
export function guarded(shell, dir) {
  const run = join(dir, 'browser.sh'), said = join(dir, 'browser.log'), mac = process.platform === 'darwin';
  if (process.platform === 'win32') throw Error('Software runs are not guarded on this system yet');
  if (mac && !existsSync('/usr/bin/sandbox-exec')) throw Error('The system cannot keep the graphics chip shut here');
  const quoted = x => `'${x.replaceAll("'", `'\\''`)}'`;
  writeFileSync(said, ''); writeFileSync(run, `#!/bin/sh\nexec 2>>${quoted(said)}\necho 'soft-browser: listening' >&2\nexec ${mac ? `/usr/bin/sandbox-exec -p ${quoted(PROFILE)} ` : ''}${quoted(shell)} "$@"\n`); chmodSync(run, 0o755);
  return { run, said, watch(each) {
    let at = 0, rest = '', lines = 0;
    const read = () => { const all = readFileSync(said); if (all.length <= at) return; const parts = (rest + all.subarray(at).toString('utf8')).split('\n'); at = all.length; rest = parts.pop(); for (const l of parts) { lines++; each(l); } };
    const clock = setInterval(read, 500); clock.unref(); return { heard: () => { read(); return lines > 0; }, end: () => { read(); clearInterval(clock); } };
  } };
}
/** `args` are added to those that keep the chip shut; `log` gets every line the browser writes; `driver` chooses swiftshader or lavapipe. */
export async function softBrowser(chromium, { args = [], log = () => {}, driver } = {}) {
  const plan = softwareLaunch(driver, { args });
  if (!plan.ok) throw faultError(plan.error);
  const { driver: chosen, args: launchArgs, ignoreDefaultArgs, env } = plan.value;
  const dir = mkdtempSync(join(tmpdir(), 'soft-browser-'));
  const found = findShell(), shell = chosen === 'lavapipe' ? withoutSwiftShader(found) : process.env.SOFT_CHROME ? found : withLlvm(found);
  const g = guarded(shell, dir);
  let browser;
  process.once('exit', () => rmSync(dir, { recursive: true, force: true }));
  const ear = g.watch(line => {
    const real = realAdapter(line); log(line);
    if (!real) return;
    console.error(`STOP: a software run took the real graphics chip: ${real}`);
    setTimeout(() => process.exit(STOPPED), 3000);
    void Promise.resolve(browser?.close()).catch(() => {}).finally(() => process.exit(STOPPED));
  });
  browser = await chromium.launch({
    executablePath: g.run,
    args: launchArgs,
    ...(ignoreDefaultArgs.length ? { ignoreDefaultArgs } : {}),
    ...(env ? { env } : {}),
  });
  browser.on('disconnected', () => ear.end());
  if (!ear.heard()) { await browser.close(); throw Error('Nothing is heard of the browser\'s log'); }
  const checked = await verifySoftwareAdapter(browser, chosen);
  if (!checked.ok) { await browser.close(); throw faultError(checked.error); }
  verifiedAdapters.set(browser, checked.value);
  console.log(`software adapter (${chosen}): ${checked.value.adapter}`);
  return browser;
}
/** Reads the browser's WebGPU adapter and verifies that it matches `driver`, returning a named fault if not. */
export async function verifySoftwareAdapter(browser, driver) {
  return checkSoftwareAdapter(driver, await adapterDetails(browser));
}
/** The software browser with a door for a tool that listens to every worker, which Playwright's own line does not reach. */
export async function listeningBrowser(chromium, { log = () => {}, driver } = {}) {
  const plan = softwareLaunch(driver);
  if (!plan.ok) throw faultError(plan.error);
  const { driver: chosen, args: launchArgs, env } = plan.value;
  const dir = mkdtempSync(join(tmpdir(), 'soft-browser-')), g = guarded(findShell(), dir), port = await freePort(), root = `http://127.0.0.1:${port}`;
  g.watch(line => {
    log(line);
    if (!realAdapter(line)) return;
    console.error(`STOP: a software run took the real graphics chip: ${line}`);
    process.exit(STOPPED);
  });
  const shell = spawn(g.run, [`--remote-debugging-port=${port}`, `--user-data-dir=${join(dir, 'data')}`, ...launchArgs, '--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'], { stdio: 'ignore', ...(env ? { env } : {}) });
  process.once('exit', () => { shell.kill(); rmSync(dir, { recursive: true, force: true }); });
  let version;
  for (let i = 0; i < 120 && !version; i++) {
    version = await fetch(root + '/json/version').then(answer => answer.json(), () => undefined);
    if (!version) await new Promise(done => setTimeout(done, 500));
  }
  if (!version) throw Error('The software browser did not open its door');
  const browser = await chromium.connectOverCDP(root, { timeout: 120_000 });
  const checked = await verifySoftwareAdapter(browser, chosen);
  if (!checked.ok) { await browser.close(); shell.kill(); throw faultError(checked.error); }
  verifiedAdapters.set(browser, checked.value);
  return { browser, debuggerUrl: version.webSocketDebuggerUrl };
}
export async function adapterDetails(browser) {
  const page = await browser.newPage(), url = 'http://localhost/adapter';
  try {
    await page.route(url, r => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
    await page.goto(url);
    return await page.evaluate(async () => {
      const a = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
      if (!a) return 'none';
      const info = a.info ?? {};
      return {
        vendor: String(info.vendor ?? ''),
        architecture: String(info.architecture ?? ''),
        device: String(info.device ?? ''),
        description: String(info.description ?? ''),
        isFallbackAdapter: Boolean(info.isFallbackAdapter ?? a.isFallbackAdapter),
      };
    });
  } finally { await page.close(); }
}
async function adapterOf(browser) {
  const found = await adapterDetails(browser);
  if (typeof found === 'string') return found;
  return [found.vendor, found.architecture, found.device, found.description].filter(Boolean).join(' ').trim() || 'none';
}
/** Launch options for the real chip. NOT YET TRIED on it: whether this build takes the chip shows at the first start. */
export const chipOptions = (args = []) => ({ executablePath: findShell(), args: [...new Set(['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--disable-crash-reporter',
  ...(process.platform === 'darwin' ? ['--use-angle=metal'] : []), ...args])] });
/** A browser on the real chip. `type`: chromium, or webkit for a look at Safari's engine. Anything but a real adapter is refused. */
export async function chipBrowser(type, { args = [] } = {}) {
  mayStart();
  if (type.name() === 'webkit') return type.launch();
  const browser = await type.launch(chipOptions(args));
  try {
    const found = await adapterOf(browser);
    if (/^none$|swiftshader|llvmpipe|lavapipe|mesa\s+software|warp|basic render/i.test(found)) throw Error(`Asked for the graphics chip, got ${found}`);
  } catch (e) { await browser.close(); throw e; }
  return browser;
}
/** The visible builds in Playwright's folder on a Mac, newest first. */
function installedChromium() {
  const store = process.env.PLAYWRIGHT_BROWSERS_PATH || join(homedir(), 'Library/Caches/ms-playwright');
  return (existsSync(store) ? readdirSync(store) : []).filter(d => /^chromium-\d+$/.test(d)).sort((a, b) => +b.split('-')[1] - +a.split('-')[1])
    .map(d => join(store, d, 'chrome-mac/Chromium.app/Contents/MacOS/Chromium'));
}
/**
 * A window on the Mac's own screen, on the chip, for films of the page as a person sees it (film/screen). Playwright's own Chromium, never the
 * installed browser. `pid` names the program to the recorder.
 */
export async function screenBrowser(type, { width, height }) {
  mayStart();
  const app = [type.executablePath(), ...installedChromium()].find(existsSync) ?? '', bundle = /^(.*?\.app)\//.exec(app)?.[1] ?? dirname(app);
  if (!app) throw Error('No visible browser: npx playwright install chromium');
  const bad = files(bundle).find(f => /optimization_guide_internal/.test(f));
  if (bad) throw Error(`${app} holds ${basename(bad)}: it opens the graphics chip by itself`);
  const server = await type.launchServer({ headless: false, executablePath: app, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--disable-crash-reporter', `--window-size=${width},${height}`, '--window-position=0,0'] });
  try { return { browser: await type.connect(server.wsEndpoint()), pid: server.process().pid, end: () => server.close() }; }
  catch (e) { await server.close(); throw e; }
}
/** By what is asked: SOFT=1 or SOFTWARE=1 for the processor, else the chip. */
export const openBrowser = (type, options) => (['SOFT', 'SOFTWARE'].some(k => process.env[k] && process.env[k] !== '0') ? softBrowser : chipBrowser)(type, options);
