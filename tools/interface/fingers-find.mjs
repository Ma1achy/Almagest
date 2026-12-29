// What happens today with one, two and lost fingers. node tools/interface/fingers-find.mjs [folder of the sources]
import { chromium } from '@playwright/test';
import { softBrowser } from '../soft-browser.mjs';
import { handOf, madePage } from './made-page.mjs';
const open = await madePage(process.argv[2] ?? '.'), browser = await softBrowser(chromium);
const facts = () => { const m = window.__interface.digicam, e = m.engine, c = e.session.camera, s = e.system && e.nearest?.(), h = e.here?.().offset;
  return { mode: e.mode, lens: +(e.focal() / Math.min(c.width, c.height)).toPrecision(6), crop: c.digitalZoom ?? 1, dist: s ? +Math.hypot(...s.position.map((v, i) => v - h[i])).toPrecision(6) : c.orbitDistance && +c.orbitDistance.toPrecision(6), pan: c.panGal.map(v => +v.toPrecision(4)).join(), inc: +c.inclDeg.toFixed(2), az: +c.azDeg.toFixed(2), pos: c.flyPos?.map(v => +v.toPrecision(5)).join(), quat: c.flyQuat?.map(v => +v.toFixed(3)).join(), speed: c.flySpeed, at: h?.map(v => +v.toPrecision(5)).join(), aim: m.aim, page: m.page?.id ?? null, awake: m.awake, hidden: m.hidden, idle: m.hands.idle, size: [c.width, c.height].join('x'), scroll: [scrollX, scrollY, visualViewport.scale].join(), sel: String(getSelection()).length }; };
for (const [w, h] of [[390, 844]]) for (const scene of ['spiral', 'system:1719', 'two-suns']) for (const mode of ['orbit', 'fly', 'map']) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 }), page = await ctx.newPage(), faults = await open(page), hand = await handOf(page);
  const ready = await page.evaluate(([scene, mode]) => { const { digicam: m, glass } = window.__interface; try { if (scene !== 'spiral') m.engine.loadScene(scene); } catch (e) { return String(e); } dispatchEvent(new Event('resize')); m.wake(); if (mode === 'map') m.act('map'); else { m.turn(mode); m.rest(); } glass.draw(); return ''; }, [scene, mode]);
  if (ready) { console.log(scene, mode, ready); await ctx.close(); continue; }
  await page.waitForTimeout(2500);
  const doing = async (name, f, wait = 900) => { const a = await page.evaluate(facts); await f(); await page.waitForTimeout(wait); const b = await page.evaluate(facts), d = Object.keys(b).filter(k => String(a[k]) !== String(b[k])).map(k => `${k} ${a[k]} -> ${b[k]}`); console.log(`${scene} ${mode} | ${name}: ${d.join('; ') || 'nothing'}`); };
  await doing('one finger drags, right', async () => { await hand.down(1, 250, 300); await hand.move({ 1: [330, 300] }); await hand.up(1); });
  await doing('pinch out', async () => { await hand.down(1, 180, 300); await hand.down(2, 220, 300); await hand.move({ 1: [100, 300], 2: [300, 300] }); await hand.up(2); await hand.up(1); });
  await doing('pinch in', async () => { await hand.down(1, 100, 300); await hand.down(2, 300, 300); await hand.move({ 1: [180, 300], 2: [220, 300] }); await hand.up(2); await hand.up(1); });
  await doing('pinch out, one low left', async () => { await hand.down(1, 100, 700); await hand.down(2, 200, 600); await hand.move({ 1: [60, 760], 2: [280, 480] }); await hand.up(2); await hand.up(1); });
  await doing('two fingers turn', async () => { await hand.down(1, 120, 300); await hand.down(2, 280, 300); await hand.move({ 1: [200, 220], 2: [200, 380] }); await hand.up(2); await hand.up(1); });
  await doing('pinch far in x5', async () => { for (let i = 0; i < 5; i++) { await hand.down(1, 60, 300); await hand.down(2, 330, 300); await hand.move({ 1: [175, 300], 2: [215, 300] }, 4); await hand.up(2); await hand.up(1); } });
  await doing('thumb then lost', async () => { await hand.down(1, 80, 700); await hand.move({ 1: [80, 620] }); await page.waitForTimeout(200); await hand.lost(); }, 300);
  await doing('after it', async () => {}, 900);
  await doing('thumb held, window loses focus', async () => { await hand.down(1, 80, 700); await hand.move({ 1: [80, 620] }); await page.evaluate(() => dispatchEvent(new Event('blur'))); }, 300);
  await doing('still held after it', async () => {}, 900);
  await hand.lost().catch(() => {});
  await doing('tap', async () => { await hand.tap(195, 300); });
  await doing('double tap', async () => { await hand.tap(195, 300); await page.waitForTimeout(80); await hand.tap(195, 300); }, 1500);
  await doing('long hold', async () => { await hand.down(1, 195, 300); await page.waitForTimeout(700); await hand.up(1); });
  await doing('pinch on the interface', async () => { await page.evaluate(() => { const m = window.__interface.digicam; m.open('settings'); window.__interface.glass.draw(); }); await hand.down(1, 200, 250); await hand.down(2, 330, 350); await hand.move({ 1: [100, 150], 2: [380, 500] }); await hand.up(2); await hand.up(1); });
  if (faults.length) console.log('FAULTS', faults.join('\n')); await ctx.close();
}
await browser.close();
