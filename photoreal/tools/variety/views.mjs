// Views of the whole renderer as linear frames, in software WebGPU or on a real card: for pixel comparisons, flights and light totals.
//   node tools/variety/views.mjs OUT/ VIEWS.json [photoreal folder to build, this one]
// VIEWS.json: [{ "name", "scenario", "params", "obs", "camera", "width", "height" }]; writes OUT/<name>.f32 (3 planes) and prints size, sum and hash.
import { createHash } from 'node:crypto';
import fs from 'node:fs'; import path from 'node:path';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [, , out, file, folder = '.'] = process.argv, views = JSON.parse(fs.readFileSync(file, 'utf8'));
const { buildAndServe } = await import(path.resolve(folder, 'tools/perf/lib.mjs'));
const site = await buildAndServe(); fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? (fs.existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined), args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--enable-features=Vulkan', '--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader', '--use-vulkan=swiftshader', '--no-sandbox'] });
try {
  const page = await browser.newPage({ viewport: { width: 256, height: 256 } }); page.setDefaultTimeout(1800000);
  // Software start-up takes longer than the page allows a graphics card.
  await page.addInitScript(() => { const real = window.setTimeout; window.setTimeout = (f, ms, ...a) => real(f, ms === 15000 ? 9e5 : ms, ...a);
    // The page's own frames would take the time of the captures: they stop once the session stands.
    const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = f => window.__still ? 1 : raf(f); });
  page.on('console', m => { if (m.type() === 'error' || /error|invalid/i.test(m.text())) console.log('PAGE', m.text().slice(0, 600)); }); page.on('pageerror', e => console.log('PAGE', String(e)));
  let scenario = '';
  for (const v of views) {
    const from = Date.now();
    if (v.scenario !== scenario) { scenario = v.scenario; await page.goto(`${site.url}headless.html?scenario=${scenario}`); await page.waitForFunction(() => window.__galaxySession && (window.__still = true), null, { polling: 50 }); }
    const r = await page.evaluate(async v => {
      const s = window.__galaxySession;
      if (v.params) s.setScene({ params: v.params });
      s.setInstrument({ obs: { autoExposure: false, freezeDetectorNoise: true, motionBlurStrength: 0, displayGainMult: 1, ...v.obs } });
      if (v.camera) { if (v.camera.mode) s.setCameraMode(v.camera.mode); s.setCamera(v.camera); }
      const { stage, bandIds, pixelScaleArcsec } = v;
      return s.readback({ width: v.width ?? 256, height: v.height ?? 256, stage, bandIds, pixelScaleArcsec });
    }, v);
    const data = Buffer.from(r.b64, 'base64'), f = new Float32Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.length));
    fs.writeFileSync(path.join(out, `${v.name}.f32`), data);
    console.log(v.name, r.shape.join('x'), 'sum', f.reduce((a, x) => a + x, 0), 'bad', f.filter(x => !Number.isFinite(x)).length, createHash('sha256').update(data).digest('hex').slice(0, 12), `${((Date.now() - from) / 1000).toFixed(0)} s`);
  }
} finally { await browser.close(); await site.close(); }
