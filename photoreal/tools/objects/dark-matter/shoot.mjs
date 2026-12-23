// Draw views of the dark matter mode with the real renderer on the software adapter.
// node tools/objects/dark-matter/shoot.mjs views.json outdir [name ...]
// With BENCH=1 the pass runs alone (bench.html), for dark matter only.
// A view: {name, scenario, params, obs, eye:[kpc], look:[kpc], up, fov, size:[w,h], k (kpc per scene unit), frames:[{eye,look,obs}]}.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { buildAndServe } from '../../perf/lib.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const [file, out, ...only] = process.argv.slice(2);
const views = JSON.parse(fs.readFileSync(file, 'utf8')).filter(v => !only.length || only.includes(v.name));
fs.mkdirSync(out, { recursive: true });
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const unit = v => { const l = Math.hypot(...v); return v.map(x => x/l); };
/** Camera rows right, down, back as a quaternion [x, y, z, w]. */
export function lookAt(eye, at, up = [0, 0, 1]) {
  const back = unit(eye.map((x, i) => x-at[i])), right = unit(cross(up, back)), down = cross(back, right);
  const m = [...right, ...down, ...back], q = [0, 0, 0, 0], tr = m[0]+m[4]+m[8];
  if (tr > 0) { const s = 2*Math.sqrt(1+tr); q[3] = s/4; q[0] = (m[7]-m[5])/s; q[1] = (m[2]-m[6])/s; q[2] = (m[3]-m[1])/s; }
  else { const i = m[0] > m[4] && m[0] > m[8] ? 0 : m[4] > m[8] ? 1 : 2, j = (i+1)%3, k = (i+2)%3, s = 2*Math.sqrt(1+m[4*i]-m[4*j]-m[4*k]);
    q[i] = s/4; q[3] = (m[3*k+j]-m[3*j+k])/s; q[j] = (m[3*j+i]+m[3*i+j])/s; q[k] = (m[3*k+i]+m[3*i+k])/s; }
  return q;
}

const bench = !!process.env.BENCH;
async function dev() {
  const { createServer } = await import('vite');
  const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
  await server.listen();
  return { url: `http://127.0.0.1:${server.httpServer.address().port}/`, close: () => server.close() };
}
const site = await (bench ? dev() : buildAndServe());
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/opt/pw-browsers/chromium', args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--disable-gpu-watchdog',
  '--enable-features=Vulkan', '--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader', '--use-vulkan=swiftshader'] });
try {
  let page, open = '';
  for (const v of views) {
    const start = Date.now(), [width, height] = v.size ?? [1600, 1000], key = bench ? 'bench' : v.scenario ?? 'milky_way';
    if (open !== key) {
      await page?.close();
      page = await browser.newPage({ viewport: { width, height } });
      page.on('console', m => { if (m.type() !== 'log' && m.type() !== 'info') console.log(`[${m.type()}]`, m.text().slice(0, 600)); });
      page.on('pageerror', e => console.log('[page]', String(e).slice(0, 600)));
      if (bench) {
        await page.goto(`${site.url}tools/objects/dark-matter/bench.html`);
        await page.waitForFunction(() => window.__shoot, null, { timeout: 9e4 });
        open = key;
      } else {
      // The start-up deadline assumes a graphics card. Stretch it in the served copy only.
      await page.route('**/*.js', async r => { const a = await r.fetch(); await r.fulfill({ response: a, body: (await a.text()).replace(/\b15e3\b/g, '9e5') }); });
      await page.addInitScript(() => { // No frame before the first view is set: the opening picture costs a minute here.
        window.requestAnimationFrame = f => setTimeout(function wait() { if (window.__go) f(performance.now()); else setTimeout(wait, 30); }, 30); });
      await page.goto(`${site.url}headless.html?scenario=${key}`);
      await page.waitForFunction(() => window.__galaxySession, null, { timeout: 9e5, polling: 200 });
      open = key;
      }
      console.log('ready', ((Date.now()-start)/1000).toFixed(1)+' s');
    }
    await page.setViewportSize({ width, height });
    const frames = v.frames ?? [{}];
    for (const [i, f] of frames.entries()) {
      const name = v.frames ? `${v.name}-${String(i).padStart(4, '0')}` : v.name;
      if (v.frames && fs.existsSync(path.join(out, `${name}.png`))) continue; // an interrupted clip goes on
      const s = { ...v, ...f }, k = s.k ?? 2.6/.55;
      const pose = { flyPos: s.eye.map(x => x/k), flyQuat: lookAt(s.eye, s.look ?? [0, 0, 0], s.up), flyBankRad: 0, flyVel: [0, 0, 0], fovYDeg: s.fov ?? 40 };
      if (bench) console.log(v.name, JSON.stringify(await page.evaluate(q => window.__shoot(q), { ...s, k, pose, size: [width, height] })));
      else {
      await page.evaluate(({ s, pose, w, h, k }) => {
        const g = window.__galaxySession;
        if (s.params) g.setScene({ params: { kpcPerUnit: k, ...s.params } });
        g.setInstrument({ surveyPreset: s.survey, obs: { freezeDetectorNoise: true,
          // Nothing carries over from the view before.
          darkMatter: undefined, darkMatterMix: undefined, darkMatterRange: undefined, darkMatterQuantity: undefined, darkMatterPlace: undefined, ...s.obs } });
        g.setCameraMode('fly');
        window.__before = g.telemetry();
        window.__go = true;
        g.setCamera({ width: w, height: h, ...pose });
      }, { s, k, w: width, h: height, pose });
// SETTLE=n takes the picture after n frames of the march's running mean instead of all of them.
      const enough = s.settle ?? Number(process.env.SETTLE ?? 1e9);
      for (let seen = 0;;) {
        const t = await page.evaluate(() => { const t = window.__galaxySession.telemetry(), fresh = t && t !== window.__before; if (fresh) window.__before = t;
          return { fresh, built: window.__vtReady !== false, busy: !t || t.dustAccumulating || t.hierarchy.spawnsThisFrame > 0 }; });
        // Frames before the gas and dust are built have a bare disc and do not count.
        if (t.fresh && t.built) { seen++; if (process.env.VERBOSE) console.log('frame', seen, ((Date.now()-start)/1000).toFixed(0)+' s', t.busy); }
        if (seen && (!t.busy || seen >= enough)) break;
        await new Promise(r => setTimeout(r, 150));
      }
      // Stop asking for frames, so that the capture only waits for those already sent.
      await page.evaluate(() => { window.__go = false; });
      }
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(out, `${name}.png`), timeout: 18e5 });
      if (!v.frames || i%20 === 0) console.log(name, ((Date.now()-start)/1000).toFixed(1)+' s');
    }
  }
} finally { await browser.close(); await site.close(); }
