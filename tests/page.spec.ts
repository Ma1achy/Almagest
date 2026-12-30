import { expect, test as base, type Page } from '@playwright/test';
import { hands } from '../tools/cli/session/hand.mjs';
import { ACTIONS } from '../src/ui/controls/actions';
import type { frameCounts } from '../src/ui/agent/serve.dev';
import type { look } from '../src/ui/agent/frames/data.gpu';
import type { poseOf, starAt } from '../src/ui/flight/moves.dev';
import type { Picked } from '../src/session/inquiry/pick';
import { loseDevice } from './page-loss.gpu';
import { address, marksAt, visitQuery } from './page-marks';
import { checkPicture } from './page-picture';

const PAGE = 'index.html';
const visit = PAGE + '?' + visitQuery;
// source: tools/cli/session/hand-page.mjs, time allowed to open the page and make the first picture
const withinS = 180;
const timeout = withinS * 1000;
const universe = (page: Page) => page.locator('canvas[aria-label="Universe"]');
const canvasSize = (page: Page) => universe(page).evaluate((c: HTMLCanvasElement) => [c.width, c.height]);
const laidOutWidth = (page: Page) => universe(page).evaluate(canvas => new Promise<number>(resolve => {
  const observer = new ResizeObserver(([box]) => {
    observer.disconnect();
    resolve(box!.contentRect.width);
  });
  observer.observe(canvas);
}));
type Hand = (...words: string[]) => Promise<void>;
type Where = ReturnType<typeof poseOf> & { address: string; seconds: number; star?: ReturnType<typeof starAt>; body: string | null };

const test = base.extend<{ hand: Hand }>({
  page: async ({ page, browserName }, use) => {
    const errors: string[] = [], consoleErrors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    await use(page);
    expect(errors).toEqual([]);
    if (consoleErrors.length && browserName === 'webkit' && !await page.evaluate(() => !!navigator.gpu)) {
      expect(consoleErrors).toEqual([expect.stringMatching(/^The universe could not open\b/)]);
    } else expect(consoleErrors).toEqual([]);
  },
  hand: async ({ page, context }, use) => {
    const hand = await hands({ page, context, errors: [], events: [], timeout, only: true });
    await use(async (...words) => { await hand.act(words); });
  },
});
test.describe.configure({ timeout: 3 * timeout });

async function ask<T>(page: Page, ...words: string[]) {
  const reply = await page.evaluate(words => window.almagest!.ask(words), words) as { value: T };
  return reply.value;
}
const where = (page: Page) => ask<Where>(page, 'where');
async function frame(page: Page) {
  const answer = await ask<ReturnType<typeof frameCounts>>(page, 'frame');
  expect(answer.errors).toEqual([]);
  return answer;
}
async function picture(page: Page) {
  const shot = await ask<Awaited<ReturnType<typeof look>>>(page, 'look', '--within', String(withinS));
  expect(shot.late).toEqual([]);
  expect(shot.litPixels).toBeGreaterThan(0);
  expect(shot.litPixels).toBeLessThan(shot.width * shot.height);
  expect(shot.png).toMatch(/^iVBORw0KGgo/);
  return shot;
}
async function heldMarks(page: Page) {
  expect(await ask(page, 'stop')).toMatchObject({ held: true });
  try {
    const held = await picture(page);
    expect(held.held).toBe(true);
    expect((await picture(page)).png === held.png, 'Two reads of one held picture must agree').toBe(true);
    return await marksAt(words => ask(page, ...words), address);
  } finally {
    expect(await ask(page, 'run')).toMatchObject({ held: false, changed: true });
  }
}
async function ready(page: Page) {
  await page.waitForFunction(() => window.almagest?.ready, null, { timeout });
  await expect(universe(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nearest ground' })).toBeVisible({ timeout });
  await ask(page, 'view', 'bare', '--within', String(withinS));
  const shot = await picture(page);
  const drawn = await frame(page);
  expect(drawn.host.frame).toBeGreaterThan(0);
  expect(drawn.host.marks).toBeGreaterThan(0);
  expect(drawn.chosen.web).toBeGreaterThan(0);
  expect(drawn.chosen.stars).toBeGreaterThan(0);
  expect(await canvasSize(page)).toEqual([shot.width, shot.height]);
  await checkPicture(await universe(page).screenshot({
    mask: [page.locator('body > nav, body > output, body > ul')], maskColor: 'black',
  }));
  return drawn;
}

test('opens a picture at an address or explains why WebKit cannot start', { tag: '@page-start' }, async ({ page, browserName }) => {
  await page.goto(visit);
  if (browserName === 'webkit') {
    const status = page.locator('body > output').first();
    await page.waitForFunction(() => window.almagest?.ready ||
      /^(Error: WebGPU is unavailable|Graphics unavailable\.)/.test(document.querySelector('output')?.value ?? ''), null, { timeout });
    if (!await page.evaluate(() => window.almagest?.ready)) {
      await expect(status).toBeVisible();
      const api = await page.evaluate(() => !!navigator.gpu);
      await expect(status).toHaveText(api
        ? /^Graphics unavailable\. (No graphics (adapter|device) available|Graphics limit \w+ requires \d+)$/
        : 'Error: WebGPU is unavailable');
      test.info().annotations.push({ type: 'Graphics unavailable', description: await status.innerText() });
      return;
    }
  }
  await ready(page);
  expect(await where(page)).toMatchObject({ address, seconds: 1 });
});

test('Start opens the universe, a hand shows volume cells, inspects them and returns to Bare', async ({ page, hand }) => {
  await page.goto(PAGE);
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeVisible({ timeout });
  await hand('press', 'Start');
  const before = await ready(page);
  const picker = page.getByRole('combobox', { name: 'View', exact: true });
  await hand('choose', 'View', 'Volume cells');
  await expect(picker).toHaveValue('volume');
  const cells = await picture(page);
  expect(await ask(page, 'view')).toEqual({ view: 'volume' });
  expect((await frame(page)).host.lines).toBeGreaterThan(before.host.lines);
  expect(cells.draws.map(d => d.name)).toContain('Letters');
  await hand('press', 'Inspect');
  const command = page.getByRole('textbox', { name: 'Command' });
  await command.fill('view');
  await hand('press', 'Ask');
  await expect(page.locator('section pre')).toContainText('"view": "volume"');
  await command.fill('look');
  await hand('press', 'Ask');
  const preview = page.locator('section img');
  await expect(preview).toBeVisible({ timeout });
  await expect.poll(() => preview.evaluate((image: HTMLImageElement) => [image.naturalWidth, image.naturalHeight]),
    { timeout }).toEqual([cells.width, cells.height]);
  await hand('press', 'Inspect');
  await expect(command).toBeHidden();
  await expect(preview).toBeHidden();
  await hand('choose', 'View', 'Bare');
  await expect(picker).toHaveValue('bare');
  const back = await picture(page);
  expect(await ask(page, 'view')).toEqual({ view: 'bare' });
  expect((await frame(page)).host.lines).toBe(before.host.lines);
  expect(back.draws.map(d => d.name)).not.toContain('Letters');
  expect(back.png === cells.png).toBe(false);
});

test('replaces a lost canvas device and draws the same view from the same place', async ({ page, hand }) => {
  await page.goto(visit);
  await ready(page);
  const opening = await where(page);
  await hand('drag', '400,200', '550,200');
  await expect.poll(async () => (await where(page)).lookDirection, { timeout }).not.toEqual(opening.lookDirection);
  await hand('choose', 'View', 'Volume cells');
  await expect(page.getByRole('combobox', { name: 'View', exact: true })).toHaveValue('volume');
  await picture(page);
  const marks = await heldMarks(page);
  const before = await where(page);
  const loss = await universe(page).evaluate(loseDevice);
  expect(loss, loss.text).toMatchObject({ reason: 'destroyed', states: ['recovering', 'running'], replaced: true });
  const after = await ready(page);
  expect(await where(page)).toEqual(before);
  expect(await ask(page, 'view')).toEqual({ view: 'volume' });
  expect(after.host.lines).toBeGreaterThan(0);
  expect(await heldMarks(page)).toEqual(marks);
  const size = await canvasSize(page);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
  // source: tests/unit/ui/controls/walk.test.mjs, the upright phone viewport
  await hand('size', '390x844');
  expect(await laidOutWidth(page)).toBe(390);
  expect(await canvasSize(page)).toEqual(size);
  await universe(page).evaluate(canvas => {
    canvas.style.width = '0';
    window.dispatchEvent(new PageTransitionEvent('pageshow'));
  });
  expect(await laidOutWidth(page)).toBe(0);
  expect(await canvasSize(page)).toEqual(size);
  await universe(page).evaluate(canvas => canvas.style.removeProperty('width'));
  await expect.poll(() => canvasSize(page), { timeout }).toEqual([390, 844]);
  await ready(page);
});

test('a hand flies from the web to a star, finds a world and lands', async ({ page, hand }) => {
  await page.goto(visit);
  await ready(page);
  const { width, height } = page.viewportSize()!;
  const centre = [width / 2, height / 2].join(',');
  const opening = await where(page);
  expect(opening.star).toBeUndefined();
  // source: tests/unit/ui/commands/page.test.ts, seven natural log units out into the web and back
  const wheelPx = Math.round(7 / ACTIONS.find(a => a.id === 'nearer')!.pixel!);
  await hand('wheel', centre, String(wheelPx));
  await expect.poll(async () => (await where(page)).orbitDistance, { timeout }).toBeGreaterThan(opening.orbitDistance!);
  await picture(page);
  const web = await frame(page);
  const far = await where(page);
  expect(web.chosen.web).toBeGreaterThan(0);
  expect(web.numbers.galaxies).toBeGreaterThan(0);
  expect(web.numbers.standsFor).toBeGreaterThan(web.numbers.galaxies);
  await hand('wheel', centre, String(-wheelPx));
  await expect.poll(async () => (await where(page)).orbitDistance, { timeout }).toBeLessThan(far.orbitDistance!);
  await expect.poll(async () => (await frame(page)).chosen.stars, { timeout }).toBeGreaterThan(0);
  await picture(page);
  const galaxy = await where(page);
  expect(galaxy.fovYDeg).toBe(opening.fovYDeg);
  await hand('down', 'a');
  try {
    await expect.poll(async () => (await where(page)).lookDirection, { timeout }).not.toEqual(galaxy.lookDirection);
  } finally { await hand('up', 'a'); }
  await picture(page);
  const { hit } = await ask<Picked>(page, 'what', address + '/stars');
  expect(hit).toMatchObject({ level: 'stars', drawnAs: 'mark', pixel: expect.any(Array) });
  await hand('double', hit!.pixel!.join(','));
  await expect.poll(async () => (await where(page)).star?.seed, { timeout }).toEqual(expect.any(Number));
  await expect.poll(async () => (await frame(page)).host.letters, { timeout }).toBeGreaterThan(0);
  await picture(page);
  await hand('press', 'Nearest ground');
  await expect.poll(async () => (await where(page)).body, { timeout }).toBeTruthy();
  await expect.poll(async () => (await frame(page)).numbers.patches, { timeout }).toBeGreaterThan(0);
  const planet = await where(page);
  await hand('press', 'Land');
  await expect(page.getByRole('button', { name: 'Fly', exact: true })).toBeVisible({ timeout });
  await expect(page.getByText('Ground', { exact: true })).toBeVisible({ timeout });
  const landed = await where(page);
  expect(landed.star).toEqual(planet.star);
  expect(landed.body).toBe(planet.body);
  const ground = await ask<{ world: string; aboveGroundM: number }>(page, 'physics', 'ground');
  expect(ground.world.endsWith('/' + planet.body + '/ground')).toBe(true);
  expect(ground.aboveGroundM).toBeGreaterThan(0);
  expect((await frame(page)).chosen.ground).toBeGreaterThan(0);
});

test('two visits to the same address at the same time draw the same marks', async ({ page }) => {
  const read = async () => {
    await page.goto(visit);
    await ready(page);
    expect(await where(page)).toMatchObject({ address, seconds: 1 });
    return heldMarks(page);
  };
  const first = await read();
  expect(await read()).toEqual(first);
});
