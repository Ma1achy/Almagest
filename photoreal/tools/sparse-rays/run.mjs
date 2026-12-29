// node run.mjs <script.js> '<json args>' ... : one page load per args. Run under the GPU lock from photoreal/.
import { chromium } from 'playwright'
import { mkdtempSync, readFileSync as read, rmSync, writeFileSync, mkdirSync, createWriteStream } from 'node:fs'
import { join } from 'node:path'
import { pipeline } from 'node:stream'
import { build, preview } from 'vite'
const OUT = process.env.SR_OUT, T = process.env.TMPDIR, root = process.cwd(), here = new URL('.', import.meta.url).pathname.replace(/%20/g, ' ')
const [script, ...jobs] = process.argv.slice(2)
for (const x of ['raw', 'images']) mkdirSync(join(OUT, x), { recursive: true })
const body = read(join(here, 'page.js'), 'utf8') + '\n' + read(join(here, script), 'utf8')
const dist = mkdtempSync(join(T, 'dist-'))
const cfg = { root, envDir: false, cacheDir: join(T, 'vite'), configLoader: 'runner', logLevel: 'error', build: { outDir: dist, sourcemap: false }, plugins: [{ name: 'sr', enforce: 'pre',
  buildStart() { for (const [f, n] of [['tests/motion-paths.ts', 'motion'], ['src/bench/scenarios.ts', 'scenarios'], ['src/rosse-core/camera.ts', 'cam']]) this.emitFile({ type: 'chunk', id: join(root, f), fileName: 'sr-' + n + '.js', preserveSignature: 'strict' }) },
  // Mean detector flux: shot noise would be counted as error.
  load(id) { if (!id.endsWith('/photometric/sky-and-lensing.wgsl?raw') || process.env.DETECTOR) return
    const a = read(id.split('?')[0], 'utf8'), b = a.replace('observed = detector_image(p_px,filtered.xyz);', 'observed = filtered.xyz;'); if (a === b) throw Error('detector hook'); return 'export default ' + JSON.stringify(b) },
  configurePreviewServer(s) { s.middlewares.use('/sr-write/', (q, res) => {
    if (q.method !== 'POST' || !/^\/[A-Za-z0-9._-]+$/.test(q.url)) { res.statusCode = 404; res.end(); return }
    pipeline(q, createWriteStream(join(OUT, 'raw', q.url.slice(1))), e => { res.statusCode = e ? 500 : 200; res.end(e ? 'failed' : 'ok') }) }) } }] }
let server, browser, bad = 0
try {
  await build(cfg); server = await preview({ ...cfg, preview: { host: '127.0.0.1', port: 0 } })
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
  for (const j of jobs) {
    const args = JSON.parse(j), tag = [script.replace('.js', ''), args.view, args.track, args.tag].filter(Boolean).join('-'), t0 = Date.now()
    const p = await browser.newPage({ viewport: { width: 1512, height: 945 }, deviceScaleFactor: 2 })
    p.on('pageerror', e => console.log(tag, 'pageerror', e.message)); p.on('console', m => { if (['error', 'warning'].includes(m.type()) || m.text().startsWith('SR')) console.log(tag, m.text().slice(0, 1500)) })
    try {
      await p.goto(server.resolvedUrls.local[0] + (args.query ?? '')); await p.waitForFunction(() => window.__galaxyViewer?.getState().lastTelemetry, null, { timeout: 120000 }).catch(async e => { console.log(tag, await p.evaluate(() => document.body.innerText.slice(0, 800))); throw e })
      const res = await p.evaluate(({ body, args }) => new Function('args', 'return (async()=>{' + body + '\n})()')(args), { body, args })
      writeFileSync(join(OUT, 'raw', tag + '.json'), JSON.stringify(res)); console.log(tag, 'done', ((Date.now() - t0) / 1000).toFixed(0) + ' s')
    } catch (e) { bad++; console.log(tag, 'FAILED', e.message.slice(0, 1500)) } finally { await p.close() }
  }
} finally { await browser?.close(); await server?.close(); rmSync(dist, { recursive: true, force: true }) }
process.exit(bad ? 1 : 0)
