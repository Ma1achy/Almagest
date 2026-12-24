// Real pointer events on every page of the interface: what begins on it never moves the scene, what begins on the scene stays the scene's.
// node tools/interface/pointer.mjs   (software browser, no graphics; through the queue for the processor). ONLY='phone measure' takes one page
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { softBrowser } from '../soft-browser.mjs';

const { outputFiles } = await build({ entryPoints: ['tests/pointer/page.ts'], bundle: true, write: false, format: 'esm', target: 'es2022', loader: { '.wgsl': 'text' }, external: ['node:*'], define: { __ALMAGEST_BUILD_SOURCE__: '"pointer test"', 'import.meta.env': '{}', 'import.meta.glob': 'noFiles' }, banner: { js: 'const noFiles = () => ({});' }, logLevel: 'error',
  plugins: [{ name: 'raw', setup(b) { b.onResolve({ filter: /\?/ }, a => ({ path: join(a.resolveDir, a.path), namespace: 'raw' })); b.onLoad({ filter: /.*/, namespace: 'raw' }, a => /\?raw$/.test(a.path) ? { contents: readFileSync(a.path.slice(0, -4), 'utf8'), loader: 'text' } : { contents: 'export default ""', loader: 'js' }); b.onResolve({ filter: /^node:/ }, a => ({ path: a.path, namespace: 'node' })); b.onLoad({ filter: /.*/, namespace: 'node' }, () => ({ contents: 'export const deflateSync = x => x;', loader: 'js' })); } }] });
const html = `<!doctype html><style>html,body{margin:0;height:100%}#viewport-root{position:absolute;inset:0}#galaxy-canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none}${readFileSync('src/style.css', 'utf8')}</style><div id="viewport-root"><canvas id="galaxy-canvas"></canvas></div><script type="module" src="/page.js"></script>`;
const browser = await softBrowser(chromium), bad = [], faults = [];
let tried = 0, left = 0;
for (const [size, width, height, touch] of [['desk', 1440, 900, false], ['phone', 390, 844, true]]) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch }), page = await context.newPage(), cdp = await context.newCDPSession(page);
  page.on('pageerror', e => faults.push(`${size}: ${e.stack?.split('\n').slice(0, 4).join(' | ') ?? e.message}`));
  await page.route('**/*', r => r.fulfill(r.request().url().endsWith('page.js') ? { contentType: 'text/javascript', body: outputFiles[0].text } : { contentType: 'text/html', body: html }));
  await page.goto('http://127.0.0.1:9/'); await page.waitForFunction(() => window.__interface?.digicam.engine && window.eye, null, { timeout: 20000 }).catch(e => { console.log(faults.join('\n')); throw e; });
  const eye = () => page.evaluate(() => window.eye()), rest = () => page.evaluate(() => new Promise(done => { let was = '', same = 0; const look = () => { const is = window.eye() + window.__interface.digicam.hands.idle; same = is === was ? same + 1 : 0; was = is; if (same > 3) done(); else requestAnimationFrame(look); }; requestAnimationFrame(look); }));
  /** `hand`: mouse or finger. */
  const drag = async (hand, [x, y], [X, Y]) => {
    if (hand === 'mouse') { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(X, Y, { steps: 5 }); await page.mouse.up(); }
    else { const say = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1] }] : [] }); await say('touchStart', [x, y]); for (let i = 1; i <= 5; i++) await say('touchMove', [x + (X - x) * i / 5, y + (Y - y) * i / 5]); await say('touchEnd'); }
    await rest();
  };
  const free = (x, y) => page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id === 'galaxy-canvas', [x, y]);
  const states = await page.evaluate(() => { const m = window.__interface.digicam, out = [['rest', null], ...['orbit', 'fly', 'light', 'time', 'camera', 'measure'].map(x => [x, null])]; for (const p of ['settings', 'make', 'places', 'find', 'keys']) { m.act(p); for (let i = 0; i < Math.max(1, m.tabs().length); i++) out.push([p, i]); m.page = null; } m.act('orbit'); return out; });
  for (const [name, tab] of states) {
    if (process.env.ONLY && process.env.ONLY !== `${size} ${name}`) continue;
    const open = () => page.evaluate(([name, tab]) => { const { digicam: m, glass } = window.__interface; m.page = null; m.measure = null; m.hidden = false; m.typing = null; if (name === 'rest') { m.act('orbit'); m.rest(); } else { m.wake(); m.turn('orbit'); if (name !== 'orbit') m.act(name); if (m.page && tab !== null) m.tab(0, tab); } glass.draw(); }, [name, tab]).then(rest);
    await open();
    const boxes = await page.evaluate(() => [...document.querySelectorAll('#catch > *')].map(e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }));
    if (!boxes.length) bad.push(`${size} ${name} ${tab ?? ''}: nothing catches`);
    for (const [k, [l, t, r, b]] of boxes.entries()) for (const [u, v] of [[.04, .06], [.5, .5], [.27, .8], [.96, .94]]) {
      const x = Math.min(width - 2, Math.max(1, l + (r - l) * u)), y = Math.min(height - 2, Math.max(1, t + (b - t) * v));
      await open();
      // A slider's own drag may set a value that moves the eye: that is what it is for.
      if (await page.evaluate(([x, y]) => /^(meter|gauge|pad|mode|row|quick|line)-?/.test(document.elementFromPoint(x, y)?.dataset?.id ?? ''), [x, y])) continue;
      for (const hand of touch ? ['mouse', 'finger'] : ['mouse']) {
        // The bottom line is shorter for a finger than for keys: what it has left is the scene's again.
        if (await free(x, y)) { left++; continue; }
        const was = await eye(); tried++; await drag(hand, [x, y], [width * .3, height * .35]);
        if (await eye() !== was) bad.push(`${size} ${name} ${tab ?? ''} area ${k} at ${u},${v}: a ${hand}'s drag moved the scene`);
      }
      await open(); const was = await eye(); await page.mouse.move(x, y); if (await free(x, y)) { left++; continue; } await page.mouse.wheel(0, 240); await rest(); if (await eye() !== was) bad.push(`${size} ${name} ${tab ?? ''} area ${k} at ${u},${v}: the wheel moved the scene`);
    }
    // The scene's own: begun on it, over the interface, and let go there.
    await open();
    const spot = await page.evaluate(([w, h]) => { for (const v of [.3, .5, .1, .62, .7, .04]) for (const u of [.12, .3, .5, .04]) if (document.elementFromPoint(w * u, h * v)?.id === 'galaxy-canvas') return [w * u, h * v]; return null; }, [width, height]);
    if (!spot) { bad.push(`${size} ${name} ${tab ?? ''}: the empty screen is not free`); continue; }
    for (const hand of touch ? ['mouse', 'finger'] : ['mouse']) {
      await open(); const was = await eye(), page0 = await page.evaluate(() => window.__interface.digicam.page?.id ?? null);
      // Flying, a thumb low on the left moves instead of turning.
      await drag(hand, spot, [width - 40, height - 40]);
      if (await eye() === was) bad.push(`${size} ${name} ${tab ?? ''}: a ${hand}'s drag begun on the scene was lost`);
      if (await page.evaluate(() => window.__interface.digicam.page?.id ?? null) !== page0) bad.push(`${size} ${name} ${tab ?? ''}: the drag pressed something`);
    }
  }
  // A kept picture, opened: it fills the window under the interface, holds the scene still, and goes when it is closed.
  await page.evaluate(async () => {
    const { digicam: m } = window.__interface, c = document.createElement('canvas'); c.width = 960; c.height = 600;
    const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 960, 600); g.addColorStop(0, '#124'); g.addColorStop(1, '#c84'); x.fillStyle = g; x.fillRect(0, 0, 960, 600);
    const file = await new Promise(done => c.toBlob(done)); m.mode = 'orbit'; m.wake(); m.page = null;
    m.pictures = [{ ...m.engine.saved(), id: 1, name: 'Test', when: Date.now(), file, small: c }]; m.act('places'); m.press('set');
  });
  await page.waitForFunction(() => { const i = document.querySelector('.shown'); return i && !i.hidden && i.complete && i.naturalWidth === 960; }, null, { timeout: 5000 }).catch(() => bad.push(`${size}: the opened picture is not shown`));
  const box = await page.evaluate(() => { const r = document.querySelector('.shown').getBoundingClientRect(); return [r.width, r.height].join(); });
  if (box !== [width, height].join()) bad.push(`${size}: the opened picture is ${box}`);
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, `opened-${size}.png`) });
  const still = await eye(); await drag('mouse', [width * .3, height * .6], [width * .5, height * .4]); if (touch) await drag('finger', [width * .3, height * .6], [width * .5, height * .4]);
  if (await eye() !== still) bad.push(`${size}: a drag on the opened picture moved the scene behind it`);
  if (await page.evaluate(() => window.__interface.digicam.page?.id) !== 'picture') bad.push(`${size}: a drag closed the picture`);
  await page.keyboard.press('Escape'); await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  if (!await page.evaluate(() => document.querySelector('.shown').hidden)) bad.push(`${size}: the picture stays after Back`);
  console.log(size, states.length, 'states'); await context.close();
}
await browser.close();
console.log(`${tried} drags on the interface, ${left} points that it had left`); for (const x of [...faults, ...bad]) console.log('FAULT', x);
process.exit(bad.length || faults.length ? 1 : 0);
