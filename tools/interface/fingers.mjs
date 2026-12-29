// Made fingers on a phone: what one, two and lost fingers do to the picture and to a list.
// node tools/interface/fingers.mjs   (software browser, no graphics; through the queue for the processor). ROOT=folder of other sources. A made finger is not a real phone.
import { chromium } from '@playwright/test';
import { softBrowser } from '../soft-browser.mjs';
import { handOf, madePage } from './made-page.mjs';

const open = await madePage(process.env.ROOT ?? '.'), browser = await softBrowser(chromium), bad = []; let tried = 0;
const facts = () => { const m = window.__interface.digicam, e = m.engine, c = e.session.camera, s = e.system && e.nearest(), h = e.here().offset;
  return { lens: +(e.focal() / Math.min(c.width, c.height)).toPrecision(6), dist: s ? Math.hypot(...s.position.map((v, i) => v - h[i])) : c.orbitDistance, eye: JSON.stringify([c.inclDeg, c.azDeg, c.panGal, c.orbitDistance, c.flyPos, c.flyQuat, c.place?.at.offset]), place: JSON.stringify([c.flyPos, c.place?.at.offset]), page: m.page?.id ?? null, top: m.page?.top ?? 0, awake: m.awake, kept: JSON.stringify(m.settings), idle: m.hands.idle, window: [scrollX, scrollY, visualViewport.scale].join(), marked: String(getSelection()).length }; };
for (const [size, W, H] of [['upright', 390, 844], ['own window', 402, 660], ['low', 844, 390]]) for (const scene of ['spiral', 'system:1719']) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 }), page = await ctx.newPage(), faults = await open(page), hand = await handOf(page);
  const see = () => page.evaluate(facts), wait = ms => page.waitForTimeout(ms), is = (name, ok, more = '') => { tried++; if (!ok) bad.push(`${size} ${scene} | ${name} ${JSON.stringify(more)}`); };
  const rest = () => page.evaluate(() => new Promise(done => { let was = '', same = 0, n = 0; const look = () => { const m = window.__interface.digicam, is = window.eye() + m.hands.idle + (m.page?.top ?? 0); same = is === was ? same + 1 : 0; was = is; if (same > 4 || ++n > 400) done(); else requestAnimationFrame(look); }; requestAnimationFrame(look); }));
  const state = f => page.evaluate(s => { const { digicam: m, glass } = window.__interface; m.page = null; m.measure = null; m.looking = false; m.engine.halt(); m.wake(); (0, eval)(s)(m); m.told = null; glass.draw(); }, f.toString()).then(rest);
  await page.evaluate(scene => { const { digicam: m } = window.__interface; m.settings.first = false; if (scene !== 'spiral') m.engine.loadScene(scene); dispatchEvent(new Event('resize')); }, scene); await wait(400);
  const X = W * .4, Y = H * .25; let a, b;
  await hand.tap(X, Y); await rest(); await state(m => { m.turn('orbit'); }); a = await see(); await hand.down(1, X - 60, Y); await hand.move({ 1: [X + 40, Y + 10] }); await hand.up(1); await rest(); b = await see(); is('one finger turns', a.eye !== b.eye);
  a = b; await hand.down(1, X - 20, Y); await hand.down(2, X + 20, Y); await hand.move({ 1: [X - 90, Y], 2: [X + 90, Y] }); await hand.up(2); await hand.up(1); await rest(); b = await see(); is('spreading two fingers comes nearer', b.dist < .7 * a.dist, [a.dist, b.dist]); is('and leaves the lens', a.lens === b.lens, [a.lens, b.lens]);
  a = b; await hand.down(1, X - 90, Y); await hand.down(2, X + 90, Y); await hand.move({ 1: [X - 30, Y], 2: [X + 30, Y] }); await hand.up(2); await hand.up(1); await rest(); b = await see(); is('closing them goes farther', b.dist > 1.3 * a.dist, [a.dist, b.dist]); is('and leaves the lens too', a.lens === b.lens); is('and all is at rest again', b.idle);
  await state(m => { m.turn('orbit'); m.rest(); }); a = await see(); await hand.down(1, X, Y); await hand.move({ 1: [X + 3, Y + 3] }, 3); await hand.up(1); await rest(); b = await see(); is('a tap that trembles moves nothing', a.eye === b.eye); is('and is still a tap', b.awake);
  is('the page beneath never moves', b.window === '0,0,1' && !b.marked, b.window);
  // A thumb that flies, and is lost.
  const tx = W * .2, ty = H * .75;
  await state(m => { m.turn('fly'); m.rest(); }); a = await see(); await hand.down(1, tx, ty); await hand.move({ 1: [tx, ty - 60] }); await wait(200); b = await see(); is('a thumb moves one', a.place !== b.place);
  await hand.lost(); await wait(1700); a = await see(); await wait(300); b = await see(); is('taken away by the system, it flies no farther', a.place === b.place && b.idle);
  await hand.down(1, tx, ty); await hand.move({ 1: [tx, ty - 60] }); await wait(100); await page.evaluate(() => dispatchEvent(new Event('blur'))); await wait(1700); a = await see(); await hand.move({ 1: [tx, ty - 80] }); await wait(300); b = await see(); is('when the window is left, it flies no farther, also when the finger still moves', a.place === b.place); await hand.lost();
  await page.evaluate(([x, y]) => { const el = document.getElementById('galaxy-canvas'), say = (type, X, Y) => el.dispatchEvent(new PointerEvent(type, { pointerId: 77, pointerType: 'touch', clientX: X, clientY: Y, bubbles: true })); say('pointerdown', x, y); say('pointermove', x, y - 50); }, [tx, ty]); await wait(80); await hand.tap(W * .6, Y); await wait(1900); a = await see(); await wait(300); b = await see(); is('one that was never told to be gone flies no farther', a.place === b.place);
  // A list.
  await state(m => { m.turn('orbit'); m.act('settings'); m.tab(0, 1); }); a = await see(); const r = await page.evaluate(() => { const l = [...document.querySelectorAll('#hands [data-id^="row-"]')], q = l[Math.min(3, l.length - 1)].getBoundingClientRect(); return [q.left + 20, q.top + q.height / 2]; });
  await hand.down(1, ...r); await hand.move({ 1: [r[0], r[1] - 95] }); await wait(60); await hand.up(1); await rest(); b = await see(); is('a finger pushes the lines', b.top >= 2, b.top); is('and presses none of them', a.kept === b.kept && b.page === 'settings'); is('nor moves the scene', a.eye === b.eye);
  await hand.down(1, ...r); await hand.move({ 1: [r[0], r[1] + 200] }); await hand.up(1); await rest(); is('and back to the first', (await see()).top === 0);
  a = await see(); r.splice(0, 2, ...await page.evaluate(() => { const q = document.querySelector('#hands [data-id="row-frames"]').getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2]; })); await hand.tap(...r); await wait(60); await hand.tap(...r); await wait(60); is('a tap still changes a line', (await see()).kept !== a.kept);
  // The phone's own edges, set by hand: a browser without a notch has none.
  await page.evaluate(() => { const e = document.getElementById('edges'); e.style.padding = '47px 44px 34px 44px'; const { digicam: m, glass } = window.__interface; m.page = null; m.turn('orbit'); m.told = null; glass.draw(); }); const out = await page.evaluate(([W, H]) => [...document.querySelectorAll('#hands > *')].map(x => [x.dataset.id, x.getBoundingClientRect()]).filter(([, q]) => q.bottom > H - 30 || q.right > W - 40 || q.left < 36).map(x => x[0]), [W, H]); is('nothing to press lies in the edges of the system', !out.length, out);
  for (const f of faults) bad.push(`${size} ${scene} | fault ${f}`); await ctx.close();
}
await browser.close(); console.log(`${tried} tried`); for (const x of bad) console.log('BAD', x); process.exit(bad.length ? 1 : 0);
