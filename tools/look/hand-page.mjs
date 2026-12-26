/**
 * A visit that is used as a person uses it: the page as it is built, its own loop running, nothing of the engine taken over. In software the
 * only change is that a frame goes into a texture of the page's own (app/measure/offscreen.ts), because a canvas cannot show it.
 */
import { writeFileSync } from 'node:fs';
import { createServer, transformWithEsbuild } from 'vite';
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { freePort } from '../free-port.mjs';
import { softBrowser } from '../soft-browser.mjs';
import { pageWords } from '../../src/ui/agent-verbs.mjs';
import { usage } from '../../src/ui/verbs.mjs';
import { picture, readThings } from './see.mjs';
import { hands, padInThePage } from './hand.mjs';

export const handPage = value => typeof value === 'string' && /^(bare|app)(\?.*)?$/.test(value);
const paths = { bare: 'bare.html', app: 'index.html' };

export async function startHand(flags, settings) {
  const [kind, query = ''] = (flags.page ?? 'app').split(/\?(.*)/s);
  const [width, height] = (flags.size ?? '1280x800').split('x').map(Number);
  const timeout = 1000 * Number(flags.within ?? 180);
  let server, browser, closed = false;
  const close = async () => { if (closed) return; closed = true; try { await browser?.close(); } finally { await server?.close(); } };
  try {
    server = await createServer({ ...settings, server: { ...settings.server, port: await freePort(), strictPort: true, ws: true } });
    await server.listen();
    const root = server.resolvedUrls.local[0], url = root + paths[kind] + (query ? '?' + query : '');
    browser = await softBrowser(chromium);
    const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', acceptDownloads: false });
    const page = await context.newPage(), errors = [], events = [];
    const note = text => { if (errors.length < 40) errors.push(String(text).slice(0, 300)); };
    page.on('pageerror', e => note(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/websocket/i.test(m.text())) note(m.text()); });
    // What a press may do outside the page's document.
    for (const kind of ['download', 'filechooser', 'dialog', 'popup']) page.on(kind, thing => { events.push(kind); if (kind === 'dialog') void thing.dismiss(); if (kind === 'popup') void thing.close(); });
    const own = 'src/app/measure/offscreen.ts';
    const { code } = await transformWithEsbuild(readFileSync(own, 'utf8'), own, { format: 'iife', globalName: '__offscreen', sourcemap: false });
    await page.addInitScript(`${code}\nglobalThis.__offscreen = __offscreen; __offscreen.drawOffscreen();`);
    await page.addInitScript(padInThePage);
    await page.route('**/*', route => new URL(route.request().url()).origin === new URL(root).origin ? route.continue() : route.abort());
    const open = async () => {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout });
      await page.waitForFunction(() => (!window.almagest || window.almagest.ready) &&
        [...document.querySelectorAll('canvas')].some(c => globalThis.__offscreen.readOffscreen(c)) &&
        !globalThis.almagestPlace?.().busy, null, { timeout, polling: 500 });
      // The first picture of a page that is still making its shaders can take a minute: it is paid here, not by the first press.
      await picture(page, timeout);
    };
    await open();
    const hand = await hands({ page, context, errors, events, open, timeout });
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
    return { run, close, page, info: { page: kind, width, height }, context: async () => ({ settings: { page: flags.page ?? 'app', ...page.viewportSize() } }),
      onDeath: stop => { browser.on('disconnected', stop); page.on('crash', stop); } };
  } catch (error) { await close(); throw error; }
}
