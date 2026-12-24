// The interface over the real engine, in software: pictures of its states, a random visitor, and what it costs. Never on the graphics chip.
// node tools/interface/check.mjs <built folder> <folder for pictures> [visitor steps]
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { chromium } from '@playwright/test';
import { softBrowser } from '../soft-browser.mjs';

const [dist, out, steps = '150'] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png' };
const server = createServer((q, r) => { const f = join(dist, normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).replace(/^\/$/, '/index.html')); try { if (!statSync(f).isFile()) throw 0; r.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream' }); r.end(readFileSync(f)); } catch { r.writeHead(404); r.end(); } });
await new Promise(d => server.listen(0, '127.0.0.1', d));
const say = (...a) => console.log(`${((performance.now() - T) / 1000).toFixed(1)} s`, ...a), T = performance.now(), faults = [];
const browser = await softBrowser(chromium);
const page = await browser.newPage({ viewport: { width: Number(process.env.W ?? 960), height: Number(process.env.H ?? 600) } });
page.on('pageerror', e => { faults.push(e.message); say('PAGE ERROR', e.message, (e.stack ?? '').split('\n')[1] ?? ''); });
page.on('console', m => { if (m.type() === 'error') say('console', m.text().slice(0, 300)); });
const shot = async name => { await page.screenshot({ path: join(out, name + '.png'), timeout: 120000 }).catch(e => say('no picture of', name, e.message.split('\n')[0])); say('picture', name); };
const act = async (name, ...ids) => { await page.evaluate(ids => { const { digicam, glass } = window.__interface; for (const id of ids) digicam.act(id); glass.ask(); }, ids); await page.waitForTimeout(700); await shot(name); };
try {
  await page.goto(`http://127.0.0.1:${server.address().port}/?scenario=${process.env.SCENE ?? 'barred'}`);
  say('interface there', await page.evaluate(() => ({ since: Math.round(performance.now()), drawn: window.__interface.glass.count, state: window.__interface.digicam.state() })));
  await page.keyboard.press('Enter'); await page.waitForTimeout(200); await shot('0-starting');
  await page.waitForFunction(() => window.__galaxyViewer?.getState().lastTelemetry && window.__interface.digicam.engine, null, { timeout: 480000 });
  say('first picture of the engine'); await page.waitForTimeout(3000);
  // A real hand: keys, a click on the wheel, a drag.
  await page.keyboard.press('KeyO'); await page.waitForTimeout(400); await shot('1-orbit');
  await page.locator('[data-id=mode-light]').click(); await page.waitForTimeout(900); await shot('2-light');
  const was = await page.evaluate(() => window.__galaxyViewer.getState().camera.azDeg), W = page.viewportSize();
  await page.mouse.move(W.width * .3, W.height * .5); await page.mouse.down(); await page.mouse.move(W.width * .4, W.height * .5, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(600);
  say('a drag turned it by', await page.evaluate(a => window.__galaxyViewer.getState().camera.azDeg - a, was));
  await page.keyboard.press('Slash'); await page.waitForTimeout(400); await page.keyboard.type('spir'); await page.waitForTimeout(500); await shot('3-find'); say('find holds', await page.evaluate(() => window.__interface.digicam.page?.q)); await page.keyboard.press('Escape');
  await act('4-camera', 'camera'); await act('5-edit', 'make'); await act('6-settings', 'settings'); await act('7-map', 'fly', 'map');
  await page.waitForFunction(() => !window.__interface.digicam.engine.trip, null, { timeout: 120000 }).catch(() => say('the map never arrived')); await page.waitForTimeout(500); await shot('8-map'); await act('9-back', 'map'); await page.waitForFunction(() => !window.__interface.digicam.engine.trip, null, { timeout: 120000 }).catch(() => {});
  if (process.env.WORLD) {
    await page.evaluate(() => window.__interface.digicam.engine.loadScene('two-suns')); await page.waitForTimeout(8000); await act('10-world', 'orbit');
    await page.evaluate(() => window.__interface.digicam.engine.land()); await page.waitForFunction(() => !window.__interface.digicam.engine.trip, null, { timeout: 300000 }).catch(() => say('never landed')); await page.waitForTimeout(8000); await act('11-ground', 'walk'); await act('12-ground-map', 'map'); await page.waitForTimeout(15000); await shot('13-globe');
  }
  // At rest nothing may be drawn.
  await page.evaluate(() => { const { digicam, glass } = window.__interface; digicam.engine.halt(); digicam.rest(); glass.ask(); }); await page.waitForTimeout(3000);
  say('drawings in two seconds of rest', await page.evaluate(async () => { const g = window.__interface.glass, n = g.count; await new Promise(r => setTimeout(r, 2000)); return g.count - n; }));
  // The visitor: any zone, any key.
  const got = await page.evaluate(async steps => {
    const { digicam: m, glass } = window.__interface, costs = []; let s = 7; const r = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296, bad = [];
    for (let i = 0; i < steps; i++) {
      const zones = [...document.querySelectorAll('#hands > *')], z = zones[Math.floor(r() * zones.length)];
      if (r() < .6 && z) { z.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, clientX: r() * innerWidth, clientY: r() * innerHeight })); z.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 })); z.click?.(); }
      else { const code = ['KeyL', 'KeyC', 'KeyN', 'KeyP', 'Slash', 'Escape', 'ArrowDown', 'ArrowRight', 'Enter', 'KeyK', 'KeyV', 'KeyM', 'KeyI', 'KeyJ', 'KeyH', 'Backspace', 'KeyW'][Math.floor(r() * 17)]; dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true })); await new Promise(d => setTimeout(d, 30)); dispatchEvent(new KeyboardEvent('keyup', { code, key: code, bubbles: true })); }
      await new Promise(d => requestAnimationFrame(d)); costs.push(glass.spent);
      const c = window.__galaxyViewer.getState().camera; if (![c.zoom, ...c.panGal, ...(c.flyPos ?? [])].every(Number.isFinite)) bad.push('the eye at step ' + i);
      if (document.querySelectorAll('dialog[open]').length) bad.push('a window at step ' + i);
    }
    costs.sort((a, b) => a - b); return { bad, middle: costs[costs.length >> 1], most: costs.at(-1), fault: m.fault?.text ?? null };
  }, Number(steps));
  say('visitor', got); faults.push(...got.bad); await shot('14-after-the-visitor');
} catch (e) { faults.push(e.message); say('FAILED', e.message.slice(0, 600)); await shot('failed'); }
await browser.close(); server.close(); say(faults.length ? `faults: ${faults.join(' | ')}` : 'no faults'); process.exit(faults.length ? 1 : 0);
