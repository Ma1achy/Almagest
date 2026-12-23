// The whole renderer in software WebGPU, flown up to one of the scene's own shells: proof that the galaxy's march draws it.
//   NODE_PATH=$(npm root -g) node tools/variety/in-scene.mjs OUT.png s67109146 [distance in radii, 3] [pixels, 256] [seconds, 420]
// In a working copy raise the 15000 ms start-up deadline in connect() (gpu/context.ts) first: see docs/cloud-render.md.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { createRequire } from 'node:module';
import { buildAndServe } from '../perf/lib.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const [, , out, id, far = '3', px = '256', secs = '420'] = process.argv, root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const pop = JSON.parse(execFileSync('npx', ['vite-node', 'tools/variety/scene.ts', JSON.stringify({ find: id })], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 }));
const c = pop.centre, R = pop.radiusPc / pop.pcPerUnit, back = pop.back, eye = c.map((x, i) => x + back[i] * R * +far);
const site = await buildAndServe(), errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/opt/pw-browsers/chromium', args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--enable-features=Vulkan', '--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader', '--use-vulkan=swiftshader', '--no-sandbox'] });
try {
  const page = await browser.newPage({ viewport: { width: +px, height: +px } }); page.setDefaultTimeout(900000);
  page.on('console', m => { if (m.type() === 'error' || /error/i.test(m.text())) errors.push(m.text().slice(0, 400)); }); page.on('pageerror', e => errors.push(String(e)));
  await page.goto(`${site.url}headless.html?scenario=milky_way`); await page.waitForFunction(() => window.__galaxySession);
  await page.evaluate(({ eye, q, px }) => { const s = window.__galaxySession; s.setCameraMode('fly'); s.setCamera({ mode: 'fly', flyPos: eye, flyQuat: q, fovYDeg: 45, nearClip: 1e-7, width: px, height: px }); }, { eye, q: pop.quat, px: +px });
  const from = Date.now(); let state;
  do { await page.waitForTimeout(5000); state = await page.evaluate(() => { const t = window.__galaxySession.telemetry(); return { dust: t?.dustAccumulating, frame: t?.frame ?? t?.frameIndex }; }); } while (Date.now() - from < 1000 * +secs && (state.dust !== false || Date.now() - from < 60000));
  const data = await page.evaluate(async () => { const r = await window.__galaxySession.readback({}); const s = atob(r.data ?? r.planar ?? ''), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); const f = new Float32Array(b.buffer); let bad = 0, sum = 0; for (const x of f) { if (!Number.isFinite(x)) bad++; else sum += x; } return { keys: Object.keys(r), n: f.length, bad, sum }; }).catch(e => ({ failed: String(e).slice(0, 300) }));
  await page.screenshot({ path: out });
  console.log(JSON.stringify({ id, radiusPc: pop.radiusPc, seconds: Math.round((Date.now() - from) / 1000), state, data, errors: [...new Set(errors)].slice(0, 8) }, null, 1));
} finally { await browser.close(); await site.close(); }
