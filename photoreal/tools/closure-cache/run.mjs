// node run.mjs <script.js> '<json args>' ... : one page load per args, under the GPU lock.
import { chromium } from 'playwright'
import { mkdtempSync, readFileSync as read, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { build, preview } from 'vite'
const OUT = process.env.CC_OUT, T = process.env.TMPDIR, root = process.cwd(), here = new URL('.', import.meta.url).pathname.replace(/%20/g, ' ')
const [script, ...jobs] = process.argv.slice(2)
for (const x of ['raw', 'images']) mkdirSync(join(OUT, x), { recursive: true })
const SRC = Object.fromEntries(['build', 'compose', 'merge', 'warm'].map(n => [n, read(join(here, n + '.wgsl'), 'utf8')]))
SRC.read = read(join(root, 'src/shaders/photometric/dust-closure-read.wgsl'), 'utf8').replace(/^\/\/ #import .*$/m, read(join(root, 'src/shaders/photometric/dust-closure.wgsl'), 'utf8'))
const body = script === 'build' ? '' : read(join(here, 'page.js'), 'utf8') + '\n' + read(join(here, script), 'utf8')
// CC_DIST: a build made beforehand (run.mjs build), so the lock is not held for it and the tree can be edited meanwhile.
const made = process.env.CC_DIST, dist = made ?? mkdtempSync(join(T, 'dist-'))
const cfg = { root, envDir: false, cacheDir: join(T, 'vite'), configLoader: 'runner', logLevel: 'error', build: { outDir: dist, sourcemap: false }, plugins: [{ name: 'cc', enforce: 'pre',
  buildStart() { for (const [f, n] of [['tests/motion-paths.ts', 'motion'], ['src/bench/scenarios.ts', 'scenarios'], ['src/rosse-core/camera.ts', 'cam']]) this.emitFile({ type: 'chunk', id: join(root, f), fileName: 'cc-' + n + '.js', preserveSignature: 'strict' }) },
  // Mean detector flux: shot noise would be counted as error.
  // A fine reference takes more steps than a drawn frame may.
  load(id) { if (process.env.CC_PLAIN) return // the app's own shaders, as shipped
    if (id.endsWith('/photometric/dust-volume-march.wgsl?raw')) { const a = read(id.split('?')[0], 'utf8'), b = a.replace(/const DV_MAX_STEPS: u32 = \d+u;/, 'const DV_MAX_STEPS: u32 = 131072u;'); if (a === b) throw Error('step hook'); return 'export default ' + JSON.stringify(b) }
    if (!id.endsWith('/photometric/sky-and-lensing.wgsl?raw')) return
    const a = read(id.split('?')[0], 'utf8'), b = a.replace('observed = detector_image(p_px,filtered.xyz);', 'observed = filtered.xyz;'); if (a === b) throw Error('detector hook'); return 'export default ' + JSON.stringify(b) } }] }
let server, browser, bad = 0
try {
  if (!made || script === 'build') await build({ ...cfg, build: { ...cfg.build, emptyOutDir: true } }); if (script === 'build') process.exit(0); server = await preview({ ...cfg, preview: { host: '127.0.0.1', port: 0 } })
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
  for (const j of jobs) {
    const args = JSON.parse(j), tag = [script.replace('.js', ''), args.view, args.track, args.tag].filter(Boolean).join('-'), t0 = Date.now()
    const p = await browser.newPage({ viewport: { width: 1512, height: 945 }, deviceScaleFactor: 2 })
    p.on('pageerror', e => console.log(tag, 'pageerror', e.message)); p.on('console', m => { if (m.type() === 'error' || m.text().startsWith('CC') || m.text().includes('[Rosse GPU]')) console.log(tag, m.text().slice(0, 1500)) })
    await p.exposeFunction('ccSave', (n, s) => writeFileSync(join(OUT, 'images', n), Buffer.from(s, 'base64')))
    await p.exposeFunction('ccPart', (s) => writeFileSync(join(OUT, 'raw', tag + '.json'), s))
    try {
      await p.goto(server.resolvedUrls.local[0] + (args.query ?? '')); await p.waitForFunction(() => window.__galaxyViewer?.getState().lastTelemetry, null, { timeout: 120000 })
      const res = await p.evaluate(({ body, args, SRC }) => new Function('args', 'SRC', 'return (async()=>{' + body + '\n})()')(args, SRC), { body, args, SRC })
      writeFileSync(join(OUT, 'raw', tag + '.json'), JSON.stringify(res)); console.log(tag, 'done', ((Date.now() - t0) / 1000).toFixed(0) + ' s')
    } catch (e) { bad++; console.log(tag, 'FAILED', e.message.slice(0, 1500)) } finally { await p.close() }
  }
} finally { await browser?.close(); await server?.close(); if (!made) rmSync(dist, { recursive: true, force: true }) }
process.exit(bad ? 1 : 0)
