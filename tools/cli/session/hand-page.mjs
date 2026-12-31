import { writeFileSync } from 'node:fs';
import { createServer, preview } from 'vite';
import { existsSync, statSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { freePort } from '../browser/free-port.mjs';
import { chipBrowser, screenBrowser, softBrowser } from '../browser/soft-browser.mjs';
import { buildId, guardPage, softCanvas, judge } from '../gpu-safe/guard.mjs';
import { pageWords } from '../../../src/ui/agent/verbs.dev.mjs';
import { usage } from '../../../src/ui/verbs.mjs';
import { bareQuery } from '../twin/query.mjs';
import { newerThan } from './newer.mjs';
import { picture, readThings } from './see.mjs';
import { hands, padInThePage } from './hand.mjs';
import { recordDevice, watchPipelines } from '../inspect/record.mjs';
import { releaseVisit } from './release.mjs';

export const handPage = value => typeof value === 'string' && /^bare(\?.*)?$/.test(value);
export const pagePaths = { bare: 'index.html' };

export async function startHand(flags, settings, on = 'soft') {
  const [kind, supplied = ''] = (flags.page ?? 'bare').split(/\?(.*)/s);
  const startup = new URLSearchParams(supplied);
  if (flags.seed !== undefined || flags.change !== undefined) {
    for (const [key, value] of new URLSearchParams(bareQuery({ seed: flags.seed, change: flags.change }))) startup.set(key, value);
  }
  const query = startup.toString();
  const [width, height] = (flags.size ?? '1280x800').split('x').map(Number);
  const timeout = 1000 * Number(flags.within ?? 180);
  const soft = on !== 'chip' && on !== 'screen', screen = on === 'screen', scale = Number(process.env.GPU_PROBE ?? 0);
  let server, browser, visible, guard, closed = false;
  const costs = new Map();
  /** What each piece of work held the chip for at most, since the visit began. */
  const take = async () => {
    for (const c of await page.evaluate(async () => { await globalThis.paced.idle(); return globalThis.paced.costs(true); }))
      if (!(costs.get(c[0])?.[1] >= c[1])) costs.set(c[0], c);
  };
  let page;
  const close = async () => {
    if (closed) return;
    closed = true;
    try {
      if (guard && !screen) await take();
      await guard?.finish();
      if (guard && scale) judge([...costs.values()], scale, { state: guard });
    } finally {
      try { await browser?.close(); await visible?.end(); }
      finally { await server?.close(); }
    }
  };
  try {
    if (screen) {
      if (!existsSync('dist/index.html')) usage('A film shows the built page. Run npm run build first');
      if (newerThan('src', statSync('dist/index.html').mtimeMs)) usage('The built page is older than the source. Run npm run build first');
      server = await preview({ configFile: false, logLevel: 'error', preview: { host: '127.0.0.1', port: await freePort(), strictPort: true } });
    } else {
      server = await createServer({ ...settings, server: { ...settings.server, port: await freePort(), strictPort: true, ws: true } });
      await server.listen();
    }
    const root = server.resolvedUrls.local[0], url = root + pagePaths[kind] + (query ? '?' + query : '');
    if (screen) { visible = await screenBrowser(chromium, { width, height }); browser = visible.browser; }
    else browser = await (soft ? softBrowser : chipBrowser)(chromium);
    const context = await browser.newContext({ viewport: screen ? null : { width, height }, serviceWorkers: 'block', acceptDownloads: false });
    page = await context.newPage();
    const errors = [], events = [];
    if (soft) {
      await page.addInitScript({ content: '(' + recordDevice.toString() + ')();(' + watchPipelines.toString() + ')(GPUDevice.prototype,globalThis.deviceRecord);' });
      await softCanvas(page);
    }
    else guard = await guardPage(page, { pace: !screen, march: false, probing: scale || false, job: process.env.GPU_JOB_NAME ?? 'hand ' + flags.page, build: buildId('src') });
    const note = text => { if (errors.length < 40) errors.push(String(text).slice(0, 300)); };
    page.on('pageerror', e => note(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/websocket/i.test(m.text())) note(m.text()); });
    // What a press may do outside the page's document.
    for (const kind of ['download', 'filechooser', 'dialog', 'popup']) page.on(kind, thing => { events.push(kind); if (kind === 'dialog') void thing.dismiss(); if (kind === 'popup') void thing.close(); });
    if (!screen) await page.addInitScript(padInThePage);
    await page.route('**/*', route => new URL(route.request().url()).origin === new URL(root).origin ? route.continue() : route.abort());
    const open = async () => {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout });
      await page.waitForFunction(() => !window.almagest || window.almagest.ready, null, { timeout, polling: 100 });
      if (soft && !flags.passing) await page.waitForFunction(() => !globalThis.almagestPlace?.().busy, null, { timeout, polling: 500 });
      // The first picture of a page that is still making its shaders can take a minute: it is paid here, not by the first press.
      if (soft && !flags.passing) await picture(page, timeout);
    };
    await open();
    // A film's hand only acts: reading the page and taking its picture between two moves would hold the frames that are being filmed.
    const hand = await hands({ page, context, errors, events, open, timeout, only: !soft || /\bstamp=1\b/.test(query) });
    const release = screen && releaseVisit(page, timeout);
    const command = async request => {
      if (release && ['go', 'view', 'where'].includes(request.name)) return (await release(request)).value;
      if (!await page.evaluate(() => !!window.almagest?.ask)) usage(request.name + ' is not in yet on this page. Use see and hand');
      const reply = await page.evaluate(words => window.almagest.ask(words), pageWords(request));
      return reply.value;
    };
    const run = async ({ name, args, flags }) => {
      if (name === 'see') {
        const seen = await page.evaluate(readThings), out = flags.out ?? 'see.png';
        writeFileSync(out, await picture(page, timeout));
        const word = args.join(' ').toLowerCase(), keep = t => !word || (t.name + ' ' + t.role + ' ' + (t.value ?? '')).toLowerCase().includes(word);
        return { width: seen.width, height: seen.height, focus: seen.focus, held: hand.held(),
          things: seen.things.filter(keep).map(({ within, point, ...t }) => t), words: seen.words.filter(w => !word || w.text.toLowerCase().includes(word)),
          place: await hand.place(), errors: [...errors], out };
      }
      if (name === 'look') {
        const flight = flags.within ? { within: flags.within } : {};
        if (args.length) await command({ name: 'go', args, flags: flight });
        const view = flags.view ?? (flags.settled ? (await command({ name: 'view', args: [], flags: {} })).view : undefined);
        if (view) await command({ name: 'view', args: [view], flags: { ...flight, ...flags.rays && { rays: flags.rays } } });
        const out = flags.out ?? 'look.png';
        writeFileSync(out, await picture(page, timeout, startup.get('menu') === '0'));
        return { ...page.viewportSize(), out, ...errors.length && { errors: [...errors] } };
      }
      if (name === 'hand') return hand.act(args, flags);
      if (name === 'faults') return (await import('./faults.mjs')).faults({ page, hand: { ...hand, open }, args, flags, events, on });
      return command({ name, args, flags });
    };
    return { run, close, page, ...soft && { profiled: page }, info: { page: kind, width, height, on, ...visible && { pid: visible.pid } }, context: async () => ({ settings: { page: flags.page ?? 'bare', ...page.viewportSize() ?? { width, height } } }),
      onDeath: stop => { browser.on('disconnected', stop); page.on('crash', stop); } };
  } catch (error) { await close(); throw error; }
}
