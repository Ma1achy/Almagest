// Takes one frame of any page of the program, with no screen: node tools/debug/take.mjs OUT job.json   (places of the star systems: ../body/capture.mjs with `look`)
// A job: { page? ('headless.html'), size? [w, h] in CSS pixels, ratio?, root?,
//   ready? (an expression to wait for), keys/clicks as steps: do? [{ key }, { click: [x, y] }, { run: 'JS' }, { until: 'JS', most? (seconds, then it goes on all the same) }, { wait: ms }],
//   draw? ('nudge', 'moving': a frame in the middle of a turn, 'readback:scene', or the text of an async function), look: what page.js takes,
//   takes? [{ name, do?, draw?, look? }]: several, each in OUT/name }
// SOFT=1: software. Else the real chip, by the guard's rules: a quarter and half the size first, and nothing if a pass would hold the chip too long.
import { chromium } from '@playwright/test'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createServer } from 'vite'
import { freePort } from '../free-port.mjs'
import { STOPPED, buildId, guardPage, judge, mayStart } from '../gpu-safe/guard.mjs'
import { handMarch } from '../gpu-safe/hook.mjs'
import { openBrowser } from '../soft-browser.mjs'
import { MOVING, NUDGE, READBACK, lookInto } from './inside.mjs'

const [out, file] = process.argv.slice(2); if (!file) { console.log(readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter(l => l.startsWith('//')).map(l => l.slice(3)).join('\n')); process.exit(2) }
const job = JSON.parse(readFileSync(file, 'utf8')), soft = ['SOFT', 'SOFTWARE'].some(k => process.env[k] === '1'), root = resolve(job.root ?? resolve(import.meta.dirname, '../..')), [w, h] = job.size ?? [480, 300], t0 = Date.now(), say = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}]`, ...a)
mkdirSync(out, { recursive: true }); if (soft) Object.assign(process.env, { GPU_STOP_FILE: join(out, 'stopped'), GPU_WHOLE_FRAMES: '1' }); mayStart()
const headless = !/^index|^$/.test(job.page ?? 'headless'), server = await createServer({ root, configFile: headless ? false : join(root, 'vite.config.ts'), envFile: false, plugins: [handMarch()], logLevel: 'error', cacheDir: join(out, `vite-${process.pid}`), ...headless && { define: { __ALMAGEST_BUILD_SOURCE__: JSON.stringify({ mode: 'development' }) } }, server: { host: '127.0.0.1', port: await freePort(), strictPort: true, hmr: false, watch: null, fs: { strict: false } } }); await server.listen()
const browser = await openBrowser(chromium); let code = 0
try {
  for (const scale of soft ? [1] : [.25, .5, 1]) {
    const page = await browser.newPage({ viewport: { width: Math.round(w * scale), height: Math.round(h * scale) }, deviceScaleFactor: job.ratio ?? 1 }); page.setDefaultTimeout(0)
    page.on('pageerror', e => say('PAGE ERROR', String(e.stack).slice(0, 1200))); page.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/404/.test(m.text())) say('page:', m.text().slice(0, 800)) })
    if (soft) await page.addInitScript(() => { const old = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => old(f, ms === 15000 ? 1e6 : ms, ...a) })
    const guard = await guardPage(page, { lane: 'debug', job: createHash('sha256').update(JSON.stringify({ ...job, look: 0 })).digest('hex').slice(0, 12), build: buildId(join(root, 'src')), probing: soft || scale < 1 && scale, pace: !soft, march: job.march === true, ...soft && { stop: 1e9 } }), look = scale === 1 && await lookInto(page, { canvas: soft })
    await guard.race((async () => {
      await page.goto(server.resolvedUrls.local[0] + (job.page ?? 'headless.html'), { timeout: 120000 }); await page.waitForFunction(job.ready ?? 'window.__galaxySession', null, { timeout: 0, polling: 250 }); say('open')
      const act = async list => { for (const s of list ?? []) { if (s.key) await page.keyboard.press(s.key); if (s.click) await page.mouse.click(s.click[0] * scale, s.click[1] * scale); if (s.run) await page.evaluate(`(async () => { ${s.run} })()`); if (s.until) await page.waitForFunction(s.until, null, { polling: 250, timeout: (s.most ?? 900) * 1000 }).catch(e => { if (!s.most) throw e; say('still not so:', s.until.slice(0, 200)) }); if (s.wait) await page.waitForTimeout(s.wait); say('did', JSON.stringify(s).slice(0, 160)) } }; await act(job.do)
      for (const t of job.takes ?? [{}]) {
        const { name = '', draw = job.draw ?? 'nudge' } = t; await act(t.do); if (!look) { if (job.takes) await page.evaluate(`(${NUDGE})()`); continue }
        say('took', name, JSON.stringify(await look.take(join(out, name), { ...job.look, ...t.look }, draw === 'nudge' ? NUDGE : draw === 'moving' ? MOVING.run : draw.startsWith('readback:') ? READBACK(draw.slice(9)) : draw, draw === 'moving' ? MOVING.first : undefined)))
      }
      await guard.finish(); if (scale < 1) judge(await page.evaluate(() => globalThis.paced.costs()), scale, { state: guard })
    })()); await page.close()
  }
} catch (e) { code = /GPU (STOP|PROBE|FAILED)|GPU stopped/.test(e.message) ? STOPPED : 1; say('FAILED', String(e.stack ?? e).slice(0, 1500)) } finally { await browser.close(); await server.close() }
process.exit(code)
