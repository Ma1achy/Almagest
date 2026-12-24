// A browser that draws in software only. Installed Chrome opens the real graphics chip by itself after about three minutes, whatever
// adapter WebGPU is given (its on-device AI library does it), so software runs take Playwright's headless shell. Refuses any other
// adapter, any build with that library, and on macOS has the system refuse the chip to the whole browser. A real adapter named in the
// browser's log later on ends the process with code 86: do not try again.
import { chmodSync, existsSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';

export const STOPPED = 86;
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
  let shell = env.SOFT_CHROME;
  const builds = shell || !existsSync(store) ? [] : readdirSync(store).filter(d => /^chromium_headless_shell-\d+$/.test(d)).sort((a, b) => +b.split('-')[1] - +a.split('-')[1]);
  for (const b of builds) if ((shell = files(join(store, b)).find(f => /^(headless_shell|chrome-headless-shell)(\.exe)?$/.test(basename(f)) && statSync(f).isFile()))) break;
  if (!shell || !existsSync(shell)) throw Error(`No headless shell ${shell ? `at ${shell}` : `in ${store}`} (set SOFT_CHROME); installed Chrome is not used, it opens the graphics chip`);
  // An app bundle keeps its libraries beside the program's folder.
  const bad = files(/^(.*?\.app)\//.exec(shell)?.[1] ?? dirname(shell)).find(f => /optimization_guide_internal/.test(f));
  if (bad) throw Error(`${shell} holds ${basename(bad)}: it opens the graphics chip by itself`);
  return shell;
}
/** `args` are added to those that keep the chip shut; `log` gets every line the browser writes. */
export async function softBrowser(chromium, { args = [], log = () => {} } = {}) {
  const shell = findShell(); let executablePath = shell, browser;
  if (process.platform === 'darwin') {
    if (!existsSync('/usr/bin/sandbox-exec')) throw Error('The system cannot keep the graphics chip shut here');
    const dir = mkdtempSync(join(tmpdir(), 'soft-browser-')); process.once('exit', () => rmSync(dir, { recursive: true, force: true }));
    executablePath = join(dir, 'browser.sh'); writeFileSync(executablePath, `#!/bin/sh\nexec /usr/bin/sandbox-exec -p '${PROFILE}' "$SOFT_CHROME_PATH" "$@"\n`); chmodSync(executablePath, 0o755);
  }
  const logger = { isEnabled: name => name === 'browser', log: (_, __, message) => {
    const line = String(message), real = realAdapter(line); log(line);
    if (!real) return;
    console.error(`STOP: a software run took the real graphics chip: ${real}`);
    setTimeout(() => process.exit(STOPPED), 3000);
    void Promise.resolve(browser?.close()).catch(() => {}).finally(() => process.exit(STOPPED));
  } };
  browser = await chromium.launch({ executablePath, logger, env: { ...process.env, SOFT_CHROME_PATH: shell }, args: ['--disable-gpu', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader',
    '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--disable-crash-reporter', ...args] });
  try {
    const page = await browser.newPage(), url = 'http://localhost/adapter';
    await page.route(url, r => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
    await page.goto(url);
    const found = await page.evaluate(async () => { const a = await navigator.gpu?.requestAdapter(); return a ? `${a.info.vendor} ${a.info.architecture} ${a.info.device} ${a.info.description}` : 'none'; });
    await page.close();
    if (!/swiftshader/i.test(found)) throw Error(`The adapter is not SwiftShader: ${found}`);
    console.log(`software adapter: ${found.trim()}`);
  } catch (e) { await browser.close(); throw e; }
  return browser;
}
