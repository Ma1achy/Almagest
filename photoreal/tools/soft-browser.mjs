// A browser that draws in software only. Installed Chrome opens the real graphics chip by itself after about three minutes, whatever
// adapter WebGPU is given (its on-device AI library does it), so software runs take Playwright's headless shell. Refuses any other adapter.
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const SHELL = process.env.SOFT_CHROME ?? join(homedir(), 'Library/Caches/ms-playwright/chromium_headless_shell-1194/chrome-mac/headless_shell');
export async function softBrowser(chromium) {
  if (!existsSync(SHELL)) throw Error(`No headless shell at ${SHELL} (set SOFT_CHROME); installed Chrome is not used, it opens the graphics chip`);
  const browser = await chromium.launch({ executablePath: SHELL, args: ['--disable-gpu', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader',
    '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-crash-reporter'] });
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
