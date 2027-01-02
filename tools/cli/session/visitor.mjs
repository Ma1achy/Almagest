// The page as a visitor meets it, pressed in a browser that draws in software: node tools/cli/session/visitor.mjs [DIST] [--only NAME]
import { chromium } from '@playwright/test';
import { softBrowser } from '../browser/soft-browser.mjs';
import { softCanvas } from '../gpu-safe/guard.mjs';
import { serveBuilt, serveBuiltFolder } from './built.mjs';

// source: OURS, whole light takes a software driver minutes at the size of a screen, and the controls want no more room than this
const VIEW = { width: 640, height: 400 };
// source: tests/page.spec.ts, time allowed to open the page and make the first picture
const TIMEOUT = 180_000;
const FIRST = new URLSearchParams({ seed: '1', how: 'laid-records.realSky=1' });

const rest = process.argv.slice(2), at = rest.indexOf('--only'), only = at < 0 ? undefined : rest.splice(at, 2)[1], [dist] = rest;
const began = performance.now(), tell = (step, value) => console.log(((performance.now() - began) / 1000).toFixed(1).padStart(6), step, value === undefined ? '' : JSON.stringify(value));
const server = dist ? await serveBuiltFolder(dist) : await serveBuilt(), root = server.resolvedUrls.local[0], browser = await softBrowser(chromium);
let failures = 0;

const button = (page, name) => page.locator('body > nav').getByRole('button', { name, exact: true });
const goTo = page => page.locator('body > nav').getByRole('combobox', { name: 'Go to' });
const place = page => page.evaluate(() => { const { frame, cell, offset, moment } = globalThis.almagestPlace(); return { frame, cell, offset, moment }; });
const chosen = (page, body) => page.waitForFunction(id => { const list = document.querySelector('body > nav select[aria-label="Go to"]'); return list && !list.hidden && list.value === id; }, body, { timeout: TIMEOUT });
const shown = async (page, name) => { await button(page, name).waitFor({ state: 'visible', timeout: TIMEOUT }); };
const open = (page, url) => page.goto(url, { waitUntil: 'domcontentloaded', timeout: TIMEOUT });
const held = (page, key) => page.evaluate(name => localStorage.getItem(name), key);
const must = (is, says) => { if (!is) throw Error(says); };

/** A link with one change, made by the laws that the page itself makes a link with. */
async function linkWith(name) {
  const { createServer } = await import('vite'), maker = await createServer({ appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, watch: null } });
  try {
    const load = path => maker.ssrLoadModule('/src/' + path), [{ buildSave, saveHash }, { UniverseChanges }, { FIRST_LAWS, HOME, HOME_SYSTEM_STAR }] =
      await Promise.all([load('names/saving/write.ts'), load('names/change/updates.ts'), load('universe/address/home.ts')]);
    const changes = new UniverseChanges({ seed: 1, recipe: FIRST_LAWS });
    changes.set({ galaxy: HOME, star: { in: HOME_SYSTEM_STAR }, body: 'Mars' }, 'name', name);
    return saveHash(buildSave({ changes, moment: 0n }));
  } finally { await maker.close(); }
}

async function visit(name, work) {
  if (only && name !== only) return;
  // A new context has empty storage, as a visitor who has never been here.
  const context = await browser.newContext({ viewport: VIEW, serviceWorkers: 'block' }), page = await context.newPage(), errors = [];
  await softCanvas(page);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text().slice(0, 300)); });
  await page.route('**/*', route => new URL(route.request().url()).origin === new URL(root).origin ? route.continue() : route.abort());
  try { await work(page, root); tell('OK    ' + name, errors.length ? { errors } : undefined); }
  catch (error) {
    failures++;
    const said = await page.evaluate(() => [...document.querySelectorAll('body > nav, body > output')].map(one => one.innerText || one.value)).catch(() => []);
    tell('FAILS ' + name, { why: String(error.message).split('\n')[0], said, errors });
  }
  await context.close();
}

await visit('home', async page => {
  await open(page, root);
  await page.getByRole('button', { name: /^(Start|Continue)/ }).waitFor({ timeout: TIMEOUT });
  await page.waitForFunction(() => globalThis.almagestPlace?.().frame?.includes('Earth'), null, { timeout: TIMEOUT });
  tell('      Earth behind the menu', await place(page));
  must(!await page.locator('body > nav').isVisible(), 'The bar shows under the menu');
  await page.getByRole('button', { name: /^Start/ }).click();
  await chosen(page, 'Earth');
  must(!await button(page, 'Earth').isVisible(), 'The button Earth shows where the list Go to is');
  must(!await button(page, 'Keep').isVisible(), 'Keep shows where nothing came with a link');
});

await visit('earth button and reload', async page => {
  await open(page, root + '?' + FIRST);
  await shown(page, 'Nearest ground');
  await shown(page, 'Earth');
  must(!await goTo(page).isVisible(), 'The list Go to shows in the galaxy');
  await button(page, 'Earth').click();
  await chosen(page, 'Earth');
  await button(page, 'Earth').waitFor({ state: 'hidden', timeout: TIMEOUT });
  // source: ui/flight/travel.ts, a flight takes some sixteen seconds at most, and the eye rests after it
  await page.waitForFunction(() => { const now = JSON.stringify(globalThis.almagestPlace().offset), was = globalThis.stoodAt; globalThis.stoodAt = now; return now === was; }, null, { timeout: TIMEOUT, polling: 2000 });
  const before = await place(page);
  await page.reload({ waitUntil: 'domcontentloaded', timeout: TIMEOUT });
  await chosen(page, 'Earth');
  await page.waitForFunction(frame => globalThis.almagestPlace?.().frame === frame, before.frame, { timeout: TIMEOUT });
  const after = await place(page);
  tell('      before and after the reload', { before, after });
  must(JSON.stringify(before) === JSON.stringify(after), 'The page stands elsewhere after the reload');
  await open(page, root + '?' + FIRST);
  await shown(page, 'Earth');
});

await visit('link and keep', async page => {
  const link = await linkWith('Ares');
  await open(page, root + link);
  await shown(page, 'Keep');
  await page.getByText('These changes came with the link').waitFor({ timeout: TIMEOUT });
  must(!await held(page, 'almagest.universes'), 'The link was kept before Keep was pressed');
  await button(page, 'Keep').click();
  await page.getByText(/^Kept as /).waitFor({ timeout: TIMEOUT });
  await button(page, 'Keep').waitFor({ state: 'hidden', timeout: TIMEOUT });
  const keys = await page.evaluate(() => Object.keys(localStorage)), shelf = keys.find(key => /universes|shelf/.test(key)), saves = JSON.parse(await held(page, shelf) ?? '[]');
  tell('      kept', { keys, saves: saves.map(({ id, name, seed }) => ({ id, name, seed })) });
  must(saves.length === 1, 'There is not one save after Keep');
  must(page.url().endsWith('?save=' + saves[0].id), 'The address does not name the save');
  await page.reload({ waitUntil: 'domcontentloaded', timeout: TIMEOUT });
  await shown(page, 'Earth');
  await button(page, 'Earth').click();
  await chosen(page, 'Earth');
  must((await goTo(page).innerText()).includes('Ares'), 'The change is not in the save');
  must(!await button(page, 'Keep').isVisible(), 'Keep shows in a save of one\'s own');
});

await browser.close();
await server.close();
tell(failures ? failures + ' parts fail' : 'All parts are OK');
process.exit(failures ? 1 : 0);
