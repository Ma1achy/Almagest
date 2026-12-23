// Keeps a test run from holding the graphics chip, which others share. The planet captures' guard (tools/body/capture.mjs, 01379ce3a), for page tests:
// each pass goes to the chip in a command buffer of its own, marches are cut to 50 ms, a pass over MOST_MS ends the run, and so does the first lost device. Nothing is tried again.
export const BUDGET_MS = 50, MOST_MS = Number(process.env.MOST_MS ?? 400), QUERY = '?submitBudgetMs=' + BUDGET_MS
/** In the page, before its own code. */
export function onePassASubmit(most) {
  if (!globalThis.GPUDevice) return
  const say = (what, x = '') => console.log(`CC ${new Date().toISOString()} ${what} ${x}`), ask = GPUAdapter.prototype.requestDevice
  GPUAdapter.prototype.requestDevice = async function (...a) { const d = await ask.apply(this, a); void d.lost.then(i => { if (i.reason !== 'destroyed') say('DEVICE LOST', `reason "${i.reason}" message "${i.message}" while ${globalThis.__doing ?? '?'}`) }); return d }
  const make = GPUDevice.prototype.createCommandEncoder, submit = GPUQueue.prototype.submit, parts = new WeakMap(), passes = globalThis.__passes = {}
  GPUDevice.prototype.createCommandEncoder = function (...a) {
    const device = this, done = []; let inner = make.apply(device, a), label = '', used = false
    const cut = next => { if (used) { done.push([label, inner.finish()]); inner = make.call(device) } label = next; used = true }
    return new Proxy({}, { get: (_, k) => {
      if (k === 'finish') return x => { const last = inner.finish(x); parts.set(last, [...done, [label || 'copies', last]]); return last }
      const v = Reflect.get(inner, k, inner); if (typeof v !== 'function') return v
      return (...x) => { if (k === 'beginComputePass' || k === 'beginRenderPass') cut(x[0]?.label ?? `${k} ${x[0]?.timestampWrites?.beginningOfPassWriteIndex ?? ''}`); return inner[k](...x) }
    }, set: (_, k, v) => Reflect.set(inner, k, v, inner) })
  }
  let last = 0
  GPUQueue.prototype.submit = function (list) {
    for (const c of list) for (const [label, one] of parts.get(c) ?? [['?', c]]) { submit.call(this, [one]); const at = performance.now()
      void this.onSubmittedWorkDone().then(() => { const now = performance.now(), ms = now - Math.max(at, last); last = now; passes[label] = Math.max(passes[label] ?? 0, ms); if (ms > most) say('SLOW PASS', `"${label}" ${Math.round(ms)} ms while ${globalThis.__doing ?? '?'}`) }, () => {}) }
  }
}
const ENDS = /DEVICE LOST|SLOW PASS|device lost|is lost|Command buffer failed|GPU Hang|Recovery #/i
/** Ends the whole run, with the reason as it came. */
export async function guard(page, tag, end) {
  const stop = why => { console.log(new Date().toISOString(), tag, 'STOPPED, no second try:', why); end() }
  page.on('console', m => { if (ENDS.test(m.text())) stop(m.text()) }); page.on('crash', () => stop('page crashed'))
  await page.addInitScript(onePassASubmit, MOST_MS)
}
