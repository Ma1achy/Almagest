// Capture jobs on a graphics chip that other work shares: see paced.js.
//
// GPU_STOP_FILE names one file for all who share the chip. A lost device writes it, with who, what and when, and while it is there
// no guarded job starts; without the name none does either. Nothing here removes it: whoever looks after the chip does, once the
// cause is known. A run without the real chip gives a file of its own.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { causeOf, machineAtStart, machineNow } from './cause.mjs'
export const STOPPED = 86 // exit code: do not try again
const code = readFileSync(new URL('paced.js', import.meta.url), 'utf8')
// A device that the page destroyed itself. A crash never gives this reason. Only a job that does it on purpose (`own`) may go on after it.
const OWN = /^\[\w+ GPU\] (Recovery #\d+: )?Graphics device lost \(destroyed\): Device was destroyed\.?\s*$/
const LOST = /GPUCommandBuffer\w*Error|GPU Hang|device (is |was )?lost|Impacting ?Interactivity/i
// A job of several runs names a file here: any stop, also one that is no loss, then ends the runs still to come.
const jobFile = () => process.env.GPU_JOB_STOP
/** Ends this process where no stop file is named, where a graphics device was lost and nobody has looked at it yet, or where an earlier run of the same job was stopped. */
export function mayStart() {
  const no = why => { console.log('GPU STOP not started: ' + why); process.exit(STOPPED) }
  if (!process.env.GPU_STOP_FILE) no('GPU_STOP_FILE is not set. It names the stop file shared by all who use this graphics chip')
  for (const f of [process.env.GPU_STOP_FILE, jobFile()]) if (f && existsSync(f)) no(`see ${f}\n${readFileSync(f, 'utf8').trim()}`)
}
// ---- probes: a pose is drawn at a quarter and at half of its size before it is drawn whole, for each build and commit. The record
// lies beside the stop file, for all lanes.
const probes = () => `${process.env.GPU_STOP_FILE}-probes`
const commit = () => spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout?.trim() || 'no commit'
/** Name of a build: its files' contents, whatever it was made from. */
export function buildId(dir) {
  const h = createHash('sha256'); for (const f of readdirSync(dir, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => join(f.parentPath ?? f.path, f.name)).sort()) h.update(f.slice(dir.length)).update('\0').update(readFileSync(f))
  return h.digest('hex').slice(0, 16)
}
const passed = key => existsSync(probes()) ? readFileSync(probes(), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(x => x.key === key) : []
const ran = (probes, scale, name) => probes.some(x => x.scale === scale && (!name || x.uncut.includes(name)))
/**
 * Judges a picture drawn at `scale` (0.25 or 0.5) of its width and height, from paced.costs(true) in the page. Refuses, by throwing, the next
 * size where a piece would hold the chip longer than `limit` ms there: four times its time, for four times the pixels. A march is cut into rows
 * as it is sent, so each of its kernels is judged by the dearest of its smallest pieces, which only grows as wide as its rows do: twice its time.
 * For a kernel none was timed of, the rule of four holds. `state` (guardPage's): passes are recorded.
 */
export function judge(costs, scale, { limit = 100, state } = {}) {
  const all = costs.map(([name, ms, m]) => m?.small === undefined ? { name: m?.at ? `${name}, ${m.at}` : name, ms, grows: 4, chip: m?.chip } : { name: `${name}, ${m.smallAt}`, ms: m.small, grows: 2, chip: m.smallChip })
  const most = (list, f) => list.length ? list.reduce((a, b) => f(b) > f(a) ? b : a) : null, marches = costs.filter(c => c[2]?.at), clock = c => c?.says ? ` (${c.says})` : '', small = most(marches.filter(c => c[2].small !== undefined), c => c[2].small), big = most(marches, c => c[1])
  if (big) console.log(`probe at ${scale}: dearest march piece '${big[0]}' ${big[2].at}, ${big[1].toFixed(1)} ms${clock(big[2].chip)}; dearest smallest one ${small ? `'${small[0]}' ${small[2].smallAt}, ${small[2].small.toFixed(1)} ms${clock(small[2].smallChip)}` : 'not timed'}`)
  for (const [name] of marches.filter(c => c[2].small === undefined)) console.log(`probe at ${scale}: '${name}' was never timed in a smallest piece`)
  const { name, ms, grows, chip } = most(all, x => x.ms * x.grows) ?? { name: '', ms: 0, grows: 4 }
  console.log(`probe at ${scale}: nearest the limit '${name}' ${ms.toFixed(1)} ms${clock(chip)}`)
  if (grows * ms > limit) throw Error(`GPU PROBE REFUSED: '${name}' took ${ms.toFixed(1)} ms at ${scale} of the size, so about ${(grows * ms).toFixed(0)} ms at ${2 * scale}${clock(chip)}`)
  state?.probed(scale, name, ms, costs.filter(([n]) => n.startsWith('uncut ')).map(([n]) => n.slice(6)), chip)
}
/** Both sizes in one page: draw(scale) draws the picture to the end, costs() gives what judge() needs. */
export async function probe(draw, costs, options = {}) { for (const scale of [0.25, 0.5]) { await costs(); await draw(scale); judge(await costs(), scale, options) } }

/**
 * Before page.goto. The first loss, or a piece of work over the limit, ends this process there and then: Playwright kills its browser as the process exits.
 * lane, job (the pose), build (buildId of what is served): for the stop file and the probes. Without a probe of this pose, build and commit at
 * both sizes on record the job is refused, unless it is that probe: probing 0.25, 0.5, or true for both in one page.
 * allow: pipelines that march and are not cut, by their exact names, that this job may use all the same ('closure march/cl_near'); each needs to have run in the probes at both sizes.
 * march: the scene has a dust march; a job that ends without one having gone through paced.march has failed. Call state.finish() at the end. end: what to do instead, for clean-up of one's own; it must end the process, with STOPPED.
 * piece(what, ms, compiled): called for each piece of work that was sent, before a stop it causes.
 * pace: false sends the page's work whole, as a script that times frames needs it: refused unless GPU_WHOLE_FRAMES says that this has been agreed.
 */
export async function guardPage(page, { pace = true, limit = 100, stop = 400, lane = process.env.GPU_LANE ?? '', job = '', build = '', probing = false, march = true, allow = [], piece = null, own = false, end: leave = () => process.exit(STOPPED) } = {}) {
  mayStart()
  if (!pace && !process.env.GPU_WHOLE_FRAMES) throw Error('GPU REFUSED: whole frames may hold the chip too long; GPU_WHOLE_FRAMES=1 once agreed')
  if (!lane) throw Error('GPU REFUSED: whose job is it? Set lane, or GPU_LANE')
  if (!job || !build) throw Error('GPU REFUSED: job (the pose) and build are needed, to look up its probe')
  const key = [lane, job, build, commit()].join(' | '), have = passed(key), need = probing === true || probing === 0.25 ? [] : probing === 0.5 ? [0.25] : [0.25, 0.5], missing = need.filter(s => !ran(have, s))
  if (missing.length) throw Error(`GPU REFUSED: no probe at ${missing.join(' and ')} of the size on record for ${key}`)
  for (const name of allow) for (const s of need) if (!ran(have, s, name)) throw Error(`GPU REFUSED: ${name} did not run in the probe at ${s} of the size on record for ${key}`)
  console.log('GPU START ' + JSON.stringify(machineAtStart()))
  let end; const stopped = new Promise((_, no) => { end = no }); stopped.catch(() => { })
  let finished = false
  const state = { why: '', stopped, race: p => Promise.race([p, stopped]), key,
    probed(scale, name, ms, uncut, chip) { if (!probing) throw Error('not a probe'); if (scale === 0.5 && !ran(passed(key), 0.25)) throw Error('half size before a quarter'); appendFileSync(probes(), JSON.stringify({ key, scale, dearest: name, ms: +ms.toFixed(1), chip, uncut, utc: new Date().toISOString() }) + '\n') },
    /** At the end of what the page does: what was sent. Throws where the scene's march did not come through the hook. */
    async finish() {
      finished = true; if (!pace) return null
      const s = await page.evaluate(async () => { const p = globalThis.paced; await Promise.race([p?.idle?.(), new Promise(r => setTimeout(r, 1000))]); return p?.stats }); if (march && !s?.marches) throw Error('GPU FAILED: no march came through paced.march, though the scene has one'); return s
    } }
  process.once('exit', () => { if (!finished && !state.why) { console.log(`GPU FAILED: ${job} ended without finish(), so nobody knows whether its march was cut`); process.exitCode ||= 1 } })
  const halt = ({ kind, why, pass = 'not known', chip }) => {
    if (state.why) return; state.why = why; const utc = new Date().toISOString()
    // Nothing that is written or told about a stop keeps the job from being ended.
    const tried = (what, tell) => { try { tell() } catch (e) { console.log(`GPU STOP ${what} could not be written: ${e}`) } }
    try {
      const line = JSON.stringify({ utc, lane, pose: job, pass, reason: why, chip }) + '\n'
      if (kind === 'lost') tried('in the stop file', () => appendFileSync(process.env.GPU_STOP_FILE, line)); if (jobFile()) tried('in the file of the job', () => appendFileSync(jobFile(), line))
      console.log(`GPU STOP ${utc} ${lane} ${job}, ${pass}: ${why}${chip ? `; ${chip}` : ''}`); tried('with its cause', () => console.log('GPU WHY ' + causeOf({ pass, why, chip }, machineNow()).says))
    } finally { end(Error('GPU STOP ' + why)); leave() }
  }
  const told = s => { let x; try { x = JSON.parse(s) } catch { x = { kind: 'fault', why: s } } halt(x) }
  await page.exposeFunction('gpuStop', told)
  if (piece) await page.exposeFunction('gpuPiece', piece)
  // The page says it on its console too, which arrives first; the browser or the app may be the only ones left to say it.
  page.on('console', m => { const s = m.text()
    if (/^GPU (LOST|PING|STALL|CLOCK)/.test(s)) console.log(s); else if (s.startsWith('GPU STOP ')) told(s.slice(9)); else if (LOST.test(s) && !(own && OWN.test(s))) halt({ kind: 'lost', why: s }) })
  page.on('crash', () => halt({ kind: 'lost', why: 'the page crashed' }))
  await page.addInitScript({ content: `globalThis.GPU_PACED = ${JSON.stringify({ pace, limit, stop, job, allow, log: !!piece })};\n${code}` })
  return state
}
/** Before page.goto, in software: no chip to spare, only a canvas that can be read. SwiftShader on macOS gives a page no canvas texture. */
export const softCanvas = page => page.addInitScript({ content: `globalThis.GPU_PACED = { pace: true, limit: 1e9, stop: 1e9, stall: 1e9 };\n${code}` })
