import { recordDevice, watchPipelines } from '../inspect/record.mjs';
import { chromium } from '@playwright/test';
import { choosePageSource, pageSays, serveBuilt, serveBuiltFolder } from './built.mjs';
import { freePort } from '../browser/free-port.mjs';
import { permitted } from './guard.mjs';
import { softBrowser, chipBrowser } from '../browser/soft-browser.mjs';
import { acquireLock } from '../../measure/perf/lib.mjs';
import { buildId, guardPage, probe, softCanvas } from '../gpu-safe/guard.mjs';
import { usage } from '../../../src/ui/verbs.mjs';
import { barePage, bareGuard, piecesStay } from './page-guard.mjs';
import { watchRefusals } from './refusals.mjs';

const dimensions = size => {
  const [width, height] = size.split('x').map(Number);
  return { width, height };
};
export async function startPage(on, flags, settings) {
  const chip = on === 'chip';
  const source = choosePageSource(flags, process.env);
  const target = source.mode === 'remote' ? source.target : null;
  const isBuilt = source.mode === 'built-dir' || source.mode === 'built-local';
  if (target && chip) usage('Use software for a published build');
  const lock = chip && await acquireLock(permitted());
  const size = dimensions(flags.size ?? (chip ? '756x426' : '256x256'));
  let server, browser, guard, refusals, closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    refusals?.end();
    try { await guard?.finish(); }
    finally {
      try { await browser?.close(); await server?.close(); }
      finally { if (lock) { lock.release(); process.off('exit', lock.release); } }
    }
  };
  if (lock) process.once('exit', lock.release);
  try {
    if (source.mode === 'built-dir') server = await serveBuiltFolder(source.dir, { headers: settings?.server?.headers });
    else if (source.mode === 'built-local') server = await serveBuilt({ headers: settings?.server?.headers });
    else if (source.mode === 'vite') {
      const { createServer } = await import('vite');
      server = await createServer({ ...settings, server: { ...settings.server, port: await freePort(), strictPort: true, ws: true } });
      await server.listen();
    }
    console.error(pageSays(source, server));
    const url = server ? server.resolvedUrls.local[0] : target;
    browser = chip ? await chipBrowser(chromium) : await softBrowser(chromium);
    const page = await browser.newPage({ serviceWorkers:'block', viewport: chip ? {width:256,height:256} : size, reducedMotion: 'reduce' });
    const errors = [];
    refusals = watchRefusals(page);
    page.on('pageerror', error => { errors.push(error.message); console.error(error.message); });
    page.on('console', msg => { if (msg.type() === 'error') console.error(msg.text().slice(0,500)); });
    const job = 'almagest ' + JSON.stringify(flags);
    if (!chip && !target) await softCanvas(page);
    if (chip) {
      guard = await guardPage(page, bareGuard(job, buildId('src')));
      if (!process.env.GPU_COSTS) await page.addInitScript({ content: piecesStay });
    }
    await page.addInitScript({content:'('+recordDevice.toString()+')();('+watchPipelines.toString()+')(GPUDevice.prototype,globalThis.deviceRecord);'});
    if (!target) await page.addInitScript(() => {
      const keys = new Set();
      addEventListener('keydown', event => keys.add(event.code));
      addEventListener('keyup', event => keys.delete(event.code));
      addEventListener('blur', () => keys.clear());
      globalThis.heldKeys = keys;
    });
    await page.route('**/*', route => {
      const target = new URL(route.request().url());
      return target.origin === new URL(url).origin ? route.continue() : route.abort();
    });
    const { published } = await import('../remote.mjs');
    return await barePage({ page, chip, size, url, flags, close, state: guard, lock, browser, built: isBuilt }, { published, probe });
  } catch (error) { await close(); throw error; }
}
