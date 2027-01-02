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
const SOFT_ARGS = ['--disable-gpu', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--disable-crash-reporter', '--enable-logging=stderr'];
const PROFILE = '(version 1)(allow default)(deny iokit-open (iokit-user-client-class "AGXDeviceUserClient") (iokit-user-client-class "IOGPUDeviceUserClient") (iokit-user-client-class "IOAccelDevice2"))';
const files = dir => readdirSync(dir, { recursive: true }).map(f => join(dir, String(f)));
/** The adapter a line of the browser's log names, if it is a real one. */
export function realAdapter(line) {
  const m = /Selected adapter: (.*)/.exec(line);
  return m && !/swiftshader|llvmpipe|adapterType=CPU/i.test(m[1]) ? m[1].trim() : null;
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
/** `args` are added to those that keep the chip shut; `log` gets every line the browser writes. */
export async function softBrowser(chromium, { args = [], log = () => {} } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'soft-browser-')), g = guarded(process.env.SOFT_CHROME ? findShell() : withLlvm(findShell()), dir); let browser;
  process.once('exit', () => rmSync(dir, { recursive: true, force: true }));
  const ear = g.watch(line => {
    const real = realAdapter(line); log(line);
    if (!real) return;
    console.error(`STOP: a software run took the real graphics chip: ${real}`);
    setTimeout(() => process.exit(STOPPED), 3000);
    void Promise.resolve(browser?.close()).catch(() => {}).finally(() => process.exit(STOPPED));
  });
  browser = await chromium.launch({ executablePath: g.run, args: [...SOFT_ARGS,
    ...(process.platform === 'linux' ? ['--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=swiftshader'] : []), ...args] });
  browser.on('disconnected', () => ear.end());
  if (!ear.heard()) { await browser.close(); throw Error('Nothing is heard of the browser\'s log'); }
  try {
    const found = await adapterOf(browser);
    if (!/swiftshader/i.test(found)) throw Error(`The adapter is not SwiftShader: ${found}`);
    console.log(`software adapter: ${found.trim()}`);
  } catch (e) { await browser.close(); throw e; }
  return browser;
}
/** The software browser with a door for a tool that listens to every worker, which Playwright's own line does not reach. */
export async function listeningBrowser(chromium, { log = () => {} } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'soft-browser-')), g = guarded(findShell(), dir), port = await freePort(), root = `http://127.0.0.1:${port}`;
  g.watch(line => {
    log(line);
    if (!realAdapter(line)) return;
    console.error(`STOP: a software run took the real graphics chip: ${line}`);
    process.exit(STOPPED);
  });
  const shell = spawn(g.run, [`--remote-debugging-port=${port}`, `--user-data-dir=${join(dir, 'data')}`, ...SOFT_ARGS, '--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'], { stdio: 'ignore' });
  process.once('exit', () => { shell.kill(); rmSync(dir, { recursive: true, force: true }); });
  let version;
  for (let i = 0; i < 120 && !version; i++) {
    version = await fetch(root + '/json/version').then(answer => answer.json(), () => undefined);
    if (!version) await new Promise(done => setTimeout(done, 500));
  }
  if (!version) throw Error('The software browser did not open its door');
  const browser = await chromium.connectOverCDP(root, { timeout: 120_000 }), found = await adapterOf(browser);
  if (!/swiftshader/i.test(found)) { await browser.close(); shell.kill(); throw Error(`The adapter is not SwiftShader: ${found}`); }
  return { browser, debuggerUrl: version.webSocketDebuggerUrl };
}
async function adapterOf(browser) {
  const page = await browser.newPage(), url = 'http://localhost/adapter';
  await page.route(url, r => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto(url);
  const found = await page.evaluate(async () => { const a = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }); return a ? `${a.info.vendor} ${a.info.architecture} ${a.info.device} ${a.info.description}` : 'none'; });
  await page.close();
  return found;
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
    if (/^none$|swiftshader|llvmpipe|warp|basic render/i.test(found)) throw Error(`Asked for the graphics chip, got ${found}`);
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
