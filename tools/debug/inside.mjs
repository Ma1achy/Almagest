// Puts page.js into a page and writes what it sends. Used by ../body/capture.mjs (a job's `look`) and by run.mjs.
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { TEXEL, WGSL } from './wgsl.mjs'

/** Before page.goto, and after the guard's own script. canvas: true where showing a frame would lose the device (software). */
export async function lookInto(page, { canvas = false } = {}) {
  let dir = null
  await page.route(u => u.pathname === '/__look', async r => {
    const q = new URL(r.request().url()).searchParams, name = q.get('file')
    if (!dir || !/^(frame\.json|(data|wgsl)\/\w+\.(bin|wgsl))$/.test(name)) return r.fulfill({ status: 400, body: '' })
    const to = join(dir, name), body = r.request().postDataBuffer() ?? Buffer.alloc(0); mkdirSync(dirname(to), { recursive: true })
    if (q.get('at') === '0') writeFileSync(to, body); else appendFileSync(to, body)
    return r.fulfill({ status: 200, body: '' })
  })
  await page.addInitScript({ content: `(() => { const TEXEL = ${JSON.stringify(TEXEL)}, WGSL = ${WGSL}; globalThis.LOOK = ${JSON.stringify({ canvas })};\n${readFileSync(new URL('page.js', import.meta.url), 'utf8')}\n})()` })
  /** One take into the folder `to`; `run` is the text of an async function that makes the page draw, `first` of one that is not recorded, right before it. */
  return { async take(to, options, run, first = 'async () => {}') { dir = to; mkdirSync(to, { recursive: true }); return page.evaluate(`(async () => { await (${first})(); return look.take(${JSON.stringify(options)}, ${run}) })()`) } }
}
/** Makes the engine draw a whole frame anew: the camera turns by a hair, and three ticks pass. A readback draws one with no canvas. */
export const NUDGE = `async () => {
  const s = window.__galaxySession ?? window.__interface.digicam.engine.session, c = (s.state?.() ?? s).camera, q = c.flyQuat, a = 1e-5
  s.setCamera(c.mode === 'fly' ? { flyQuat: [q[0] + q[3] * a, q[1] + q[2] * a, q[2] - q[1] * a, q[3] - q[0] * a] } : { zoom: c.zoom * (1 + 1e-6) })
  for (let i = 0; i < 3; i++) await new Promise(r => requestAnimationFrame(r))
  await globalThis.paced?.idle?.()
}`
/** Turning towards the camera's place, and the frame in which it gets there: the picture in motion, to be held beside the same view at rest. */
export const MOVING = {
  first: `async () => {
    const s = window.__galaxySession ?? window.__interface.digicam.engine.session, c = (s.state?.() ?? s).camera, q = [...c.flyQuat]; if (c.mode !== 'fly') throw Error('only a camera that flies is turned here')
    globalThis.__turn = i => { const a = .004 * i, k = Math.cos(a / 2), t = Math.sin(a / 2); s.setCamera({ flyQuat: [q[0] * k - q[2] * t, q[1] * k + q[3] * t, q[2] * k + q[0] * t, q[3] * k - q[1] * t] }) }
    for (let i = -20; i < 0; i++) { __turn(i); await new Promise(r => requestAnimationFrame(r)) }
  }`,
  run: `async () => { __turn(0); await new Promise(r => requestAnimationFrame(r)); await globalThis.paced?.idle?.() }`,
}
export const READBACK = stage => `async () => { await window.__galaxySession.readback({ stage: ${JSON.stringify(stage)} }) }`
