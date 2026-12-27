/**
 * A visit that is used as a person uses it: the page as it is built, its own loop running, nothing of the engine taken over. In software the
 * only change is that a frame goes into a texture of the page's own (app/measure/offscreen.ts), because a canvas cannot show it.
 * On the screen it is a real window with the built page of dist, at the screen's own pace. That sends whole frames, so the guard asks for
 * GPU_WHOLE_FRAMES and for a probe of the same journey (GPU_JOB_NAME) at a quarter and at half of the size: on chip, with GPU_PROBE=0.25 and 0.5.
 */
import { writeFileSync } from 'node:fs';
import { createServer, preview, transformWithEsbuild } from 'vite';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { freePort } from '../free-port.mjs';
import { chipBrowser, screenBrowser, softBrowser } from '../soft-browser.mjs';
import { buildId, guardPage, judge } from '../gpu-safe/guard.mjs';
import { pageWords } from '../../src/ui/agent-verbs.mjs';
import { usage } from '../../src/ui/verbs.mjs';
import { newerThan } from './newer.mjs';
import { picture, readThings } from './see.mjs';
import { hands, padInThePage } from './hand.mjs';

export const handPage = value => typeof value === 'string' && /^(bare|app)(\?.*)?$/.test(value);
export const pagePaths = { bare: 'index.html', app: 'old.html' };

/** Frames into a texture of the page's own, as a script for the page before its own runs. */
export async function offscreenScript() {
  const own = 'src/app/measure/offscreen.ts';
  const { code } = await transformWithEsbuild(readFileSync(own, 'utf8'), own, { format: 'iife', globalName: '__offscreen', sourcemap: false });
  return `${code}\nglobalThis.__offscreen = __offscreen; __offscreen.drawOffscreen();`;
}

export async function startHand(flags, settings, on = 'soft') {
  const [kind, query = ''] = (flags.page ?? 'app').split(/\?(.*)/s);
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
      if (kind !== 'bare') usage('The built page on screen is bare. Use --page bare');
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
    if (!soft) guard = await guardPage(page, { pace: !screen, march: false, probing: scale || false, job: process.env.GPU_JOB_NAME ?? 'hand ' + flags.page, build: buildId('src') });
    const note = text => { if (errors.length < 40) errors.push(String(text).slice(0, 300)); };
    page.on('pageerror', e => note(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/websocket/i.test(m.text())) note(m.text()); });
    // What a press may do outside the page's document.
    for (const kind of ['download', 'filechooser', 'dialog', 'popup']) page.on(kind, thing => { events.push(kind); if (kind === 'dialog') void thing.dismiss(); if (kind === 'popup') void thing.close(); });
    if (soft) await page.addInitScript(await offscreenScript());
    if (!screen) await page.addInitScript(padInThePage);
    await page.route('**/*', route => new URL(route.request().url()).origin === new URL(root).origin ? route.continue() : route.abort());
    const open = async () => {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout });
      await page.waitForFunction(() => (!window.almagest || window.almagest.ready) &&
        (!globalThis.__offscreen || [...document.querySelectorAll('canvas')].some(c => globalThis.__offscreen.readOffscreen(c))) &&
        !globalThis.almagestPlace?.().busy, null, { timeout, polling: 500 });
      // The first picture of a page that is still making its shaders can take a minute: it is paid here, not by the first press.
      if (soft) await picture(page, timeout);
    };
    await open();
    // A film's hand only acts: reading the page and taking its picture between two moves would hold the frames that are being filmed.
    const hand = await hands({ page, context, errors, events, open, timeout, only: !soft || /\bstamp=1\b/.test(query) });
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
        const out = flags.out ?? 'look.png';
        writeFileSync(out, await picture(page, timeout));
        return { ...page.viewportSize(), out };
      }
      if (name === 'hand') return hand.act(args, flags);
      if (name === 'faults') return (await import('./faults.mjs')).faults({ page, hand: { ...hand, open }, args, flags, events });
      // Every other verb is the page's own to answer, where it can.
      if (!await page.evaluate(() => !!window.almagest?.ask)) usage(name + ' is not in yet on this page. Use see and hand');
      const reply = await page.evaluate(words => window.almagest.ask(words), pageWords({ name, args, flags }));
      return reply.value;
    };
    return { run, close, page, bare: kind === 'bare', info: { page: kind, width, height, on, ...visible && { pid: visible.pid } }, context: async () => ({ settings: { page: flags.page ?? 'app', ...page.viewportSize() ?? { width, height } } }),
      onDeath: stop => { browser.on('disconnected', stop); page.on('crash', stop); } };
  } catch (error) { await close(); throw error; }
}
