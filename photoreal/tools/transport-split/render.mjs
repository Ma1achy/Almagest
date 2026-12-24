// node run.mjs <script.js> '<json args>' ... : one page load per args, under the GPU lock.
// Planes travel over POST/GET /fr/<name> as raw bytes, to and from $FR_OUT/planes.
import { chromium } from 'playwright'
import { createReadStream, createWriteStream, mkdtempSync, readFileSync as read, rmSync, writeFileSync } from 'node:fs'
import { join, basename } from 'node:path'
import { build, preview } from 'vite'
import { freePort } from '../free-port.mjs'
const OUT = process.env.FR_OUT, T = process.env.TMPDIR, root = process.cwd(), here = new URL('.', import.meta.url).pathname.replace(/%20/g, ' ')
const [script, ...jobs] = process.argv.slice(2)
const body = read(join(here, 'page.js'), 'utf8') + '\n' + read(join(here, script), 'utf8')

const dist = mkdtempSync(join(T, 'dist-'))
const hook = (a, x, y) => { const b = a.replaceAll(x, y); if (a === b) throw Error('hook missed: ' + x); return b }
const sink = (req, res, next) => {
  if (!req.url.startsWith('/fr/')) return next()
  const f = join(OUT, 'planes', basename(req.url.split('?')[0]))
  if (req.method === 'POST') req.pipe(createWriteStream(f, { flags: req.url.endsWith('?append') ? 'a' : 'w' })).on('finish', () => res.end('ok'))
  else { const s = createReadStream(f); s.on('error', () => { res.statusCode = 404; res.end() }); s.pipe(res) }
}
const cfg = { root, envDir: false, cacheDir: join(T, 'vite'), configLoader: 'runner', logLevel: 'error', build: { outDir: dist, sourcemap: false }, plugins: [{ name: 'fr', enforce: 'pre',
  configurePreviewServer(s) { s.middlewares.use(sink) },
  buildStart() { for (const [f, n] of [['tests/motion-paths.ts', 'motion'], ['src/bench/scenarios.ts', 'scenarios'], ['src/rosse-core/camera.ts', 'cam']]) this.emitFile({ type: 'chunk', id: join(root, f), fileName: 'fr-' + n + '.js', preserveSignature: 'strict' }) },
  load(id) {
    if (!id.endsWith('.wgsl?raw')) return
    const src = () => read(id.split('?')[0], 'utf8')
    // Mean detector flux: shot noise would be counted as error.
    if (id.endsWith('/photometric/sky-and-lensing.wgsl?raw')) return 'export default ' + JSON.stringify(hook(src(), 'observed = detector_image(p_px,filtered.xyz);', 'observed = filtered.xyz;'))
    if (id.endsWith('/photometric/dust-volume-march.wgsl?raw')) {
      // Room for marches at 1/16 step. FR_STEPS: steps per ray in the depth plane's fourth channel (whole rays only: layers pass their opacity there).
      const deep = hook(src(), 'const DV_MAX_STEPS: u32 = 1024u;', 'const DV_MAX_STEPS: u32 = 131072u;')
      return 'export default ' + JSON.stringify(process.env.FR_STEPS ? hook(deep, 'dv_mom.x > 0.0), m_front + m_tau)', 'dv_mom.x > 0.0), f32(steps))') : deep)
    }
  } }] }
let server, browser, bad = 0
try {
  await build(cfg); server = await preview({ ...cfg, preview: { host: '127.0.0.1', port: await freePort(), strictPort: true } })
  if (process.env.FR_DRY) { console.log('build ok'); process.exit(0) }
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
  for (const j of jobs) {
    const args = JSON.parse(j), tag = [script.replace('.js', ''), args.view, args.tag].filter(Boolean).join('-'), t0 = Date.now()
    const p = await browser.newPage({ viewport: { width: 1512, height: 945 }, deviceScaleFactor: 2 })
    p.on('pageerror', e => console.log(tag, 'pageerror', e.message)); p.on('console', m => { if (m.type() === 'error' || m.text().startsWith('FR')) console.log(tag, m.text().slice(0, 1500)) })
    try {
      await p.goto(server.resolvedUrls.local[0] + (args.query ?? '')); await p.waitForFunction(() => window.__galaxyViewer?.getState().lastTelemetry, null, { timeout: 120000 })
      const res = await p.evaluate(({ body, args }) => new Function('args', 'return (async()=>{' + body + '\n})()')(args), { body, args })
      writeFileSync(join(OUT, 'raw', tag + '.json'), JSON.stringify(res)); console.log(tag, 'done', ((Date.now() - t0) / 1000).toFixed(0) + ' s')
    } catch (e) { bad++; console.log(tag, 'FAILED', e.message.slice(0, 1500)) } finally { await p.close() }
  }
} finally { await browser?.close(); await server?.close(); rmSync(dist, { recursive: true, force: true }) }
process.exit(bad ? 1 : 0)
