// Capture jobs on a graphics chip that other work shares: see paced.js.
//
// GPU_STOP_FILE names one file for all who share the chip. A lost device writes it, with who, what and when, and while it is there
// no guarded job starts; without the name none does either. Nothing here removes it: whoever looks after the chip does, once the
// cause is known. A run without the real chip gives a file of its own.
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
export const STOPPED = 86 // exit code: do not try again
const code = readFileSync(new URL('paced.js', import.meta.url), 'utf8')
const LOST = /GPUCommandBuffer\w*Error|GPU Hang|device (is |was )?lost|Impacting ?Interactivity/i
// A job of several runs names a file here: any stop, also one that is no loss, then ends the runs still to come.
const jobFile = () => process.env.GPU_JOB_STOP
/** Ends this process where no stop file is named, where a graphics device was lost and nobody has looked at it yet, or where an earlier run of the same job was stopped. */
export function mayStart() {
  const no = why => { console.log('GPU STOP not started: ' + why); process.exit(STOPPED) }
  if (!process.env.GPU_STOP_FILE) no('GPU_STOP_FILE is not set. It names the stop file shared by all who use this graphics chip')
  for (const f of [process.env.GPU_STOP_FILE, jobFile()]) if (f && existsSync(f)) no(`see ${f}\n${readFileSync(f, 'utf8').trim()}`)
}
/**
 * Before page.goto. The first loss, or a piece of work over the limit, ends this process there and then: Playwright kills its browser as the process exits.
 * lane, job (the pose): for the stop file. end: what to do instead, for clean-up of one's own; it must end the process, with STOPPED.
 * pace: false sends the page's work whole, as a script that times frames needs it: refused unless GPU_WHOLE_FRAMES says that this has been agreed.
 */
export async function guardPage(page, { pace = true, limit = 100, stop = 400, lane = process.env.GPU_LANE ?? '', job = '', end: leave = () => process.exit(STOPPED) } = {}) {
  mayStart()
  if (!pace && !process.env.GPU_WHOLE_FRAMES) throw Error('GPU REFUSED: whole frames may hold the chip too long; GPU_WHOLE_FRAMES=1 once agreed')
  if (!lane) throw Error('GPU REFUSED: whose job is it? Set lane, or GPU_LANE')
  let end; const stopped = new Promise((_, no) => { end = no }); stopped.catch(() => { })
  const state = { why: '', stopped, race: p => Promise.race([p, stopped]) }
  const halt = ({ kind, why, pass = 'not known' }) => {
    if (state.why) return; state.why = why; const utc = new Date().toISOString()
    const line = JSON.stringify({ utc, lane, pose: job, pass, reason: why }) + '\n'
    if (kind === 'lost') appendFileSync(process.env.GPU_STOP_FILE, line); if (jobFile()) appendFileSync(jobFile(), line)
    console.log(`GPU STOP ${utc} ${lane} ${job}, ${pass}: ${why}`); end(Error('GPU STOP ' + why)); leave()
  }
  const told = s => { let x; try { x = JSON.parse(s) } catch { x = { kind: 'fault', why: s } } halt(x) }
  await page.exposeFunction('gpuStop', told)
  // The page says it on its console too, which arrives first; the browser or the app may be the only ones left to say it.
  page.on('console', m => { const s = m.text()
    if (s.startsWith('GPU LOST')) console.log(s); else if (s.startsWith('GPU STOP ')) told(s.slice(9)); else if (LOST.test(s)) halt({ kind: 'lost', why: s }) })
  page.on('crash', () => halt({ kind: 'lost', why: 'the page crashed' }))
  await page.addInitScript({ content: `globalThis.GPU_PACED = ${JSON.stringify({ pace, limit, stop, job })};\n${code}` })
  return state
}

/**
 * Before the first picture of a new pose or shader: the same picture at a quarter of its width and height, then at half.
 * draw(scale) draws it to the end; costs() gives [name, ms] of its pieces of work since the last call (paced.costs(true) in the page).
 * Refuses, by throwing, the next size (four times the pixels) if a piece that is not cut by itself (`cut`) would hold the chip longer than `limit` ms.
 */
export async function probe(draw, costs, { limit = 100, cut = /^dust march$/ } = {}) {
  for (const scale of [0.25, 0.5]) {
    await costs(); await draw(scale)
    const [name, ms] = (await costs()).filter(([n]) => !cut.test(n)).reduce((a, b) => b[1] > a[1] ? b : a, ['', 0])
    console.log(`probe at ${scale}: dearest '${name}' ${ms.toFixed(1)} ms`)
    if (4 * ms > limit) throw Error(`GPU PROBE REFUSED: '${name}' took ${ms.toFixed(1)} ms at ${scale} of the size, so about ${(4 * ms).toFixed(0)} ms at ${2 * scale}`)
  }
}
