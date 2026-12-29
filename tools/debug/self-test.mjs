// The whole chain in software on a small picture with planted faults: SOFT=1 node tools/debug/self-test.mjs [OUT]
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const out = process.argv[2] ?? mkdtempSync(join(tmpdir(), 'look-')), take = join(out, 'toy'), here = import.meta.dirname; let bad = 0; mkdirSync(out, { recursive: true })
const run = (tool, ...a) => { const r = spawnSync(process.execPath, [join(here, tool), ...a], { encoding: 'utf8', env: { ...process.env, SOFT: '1' }, maxBuffer: 1 << 28 }), s = r.stdout + r.stderr; console.log(`\n$ ${tool} ${a.join(' ').replaceAll(out, 'OUT')}\n${s.slice(0, 6000)}`); return s }
const holds = (what, ok) => { console.log(`${ok ? 'HOLDS' : 'FAILS'}: ${what}`); if (!ok) bad++ }
writeFileSync(join(out, 'toy.json'), JSON.stringify({ page: 'tools/debug/toy.html', ready: 'window.ready', size: [160, 96], draw: 'async () => { await toy() }', look: { check: true, pack: ['.'], packs: 9 } }))
holds('a frame of three steps is taken', /"steps":3.*"missing":0.*"packs":3/.test(run('take.mjs', take, join(out, 'toy.json'))))
const frame = run('look.mjs', 'frame', take, '--binds'); holds('steps by pass and shader', /toy pass > toy\/land/.test(frame) && /toy pass > toy\/haze #1/.test(frame) && /toy screen > toy show\/fs/.test(frame))
holds('the half-size glow is seen as enlarged', /toy glow.*ENLARGED 2\.00/.test(run('look.mjs', 'graph', take)))
const check = run('look.mjs', 'check', take); holds('the number that is none begins in the haze', /NOT A NUMBER BEGINS at \d+ toy pass > toy\/haze.*toy sums/.test(check) && !/BEGINS.*land/.test(check))
const holes = run('look.mjs', 'holes', take, 'toy ground'), at = /follow (\S+)/.exec(holes)?.[1]; holds('the hole is found where it was planted', /1 holes/.test(holes) && at && Math.hypot(at.split(',')[0] - 60, at.split(',')[1] - 40) < 7)
holds('the hole begins in the land', /toy ground.*<<< the first that differs, after toy pass > toy\/land/.test(run('look.mjs', 'follow', take, at ?? '60,40', '0.15')))
holds('a buffer by its struct', /colour\.x=1 .*power=2 at\.x=10 at\.y=10/.test(run('look.mjs', 'dump', take, 'lamps')))
holds('alone it gives the same picture', /toy ground: 0\.00% of the numbers differ/.test(run('run.mjs', take, 'land', '--out', out)))
const one = run('run.mjs', take, 'land', '--at', '60,40', '--trace', '*'); holds('inside the hole the height returns 0, by the values of its lines', /height: d = 0\n/.test(one) && /height: return = 0\n/.test(one) && /land: h = 0\n/.test(one) && /toy ground there: 0 0 0 1, in the take 0 0 0 1/.test(one))
const cpu = run('run.mjs', take, 'land', '--at', '60,40', '--cpu', '1'); holds('the interpreter says the same', /height: d = 0\n/.test(cpu) && /land: h = 0\n/.test(cpu) && !/SAID/.test(cpu))
const nan = run('run.mjs', take, 'haze', '--at', '120,20', '--say', 'sqrt(far) @ out *= sqrt', '--say', 'far @ let far'); holds('the root of a negative number is named', /haze: far = -30/.test(nan) && /sqrt\(far\) = NaN.*first that is no finite/.test(nan))
const all = run('run.mjs', take, 'haze', '--bad', 'number'); holds('over the whole step the line where it begins', /29 pixels|haze: out = NaN NaN NaN at \d+,20, \d+ pixels/.test(all))
const px = run('run.mjs', take, 'toy screen', '--at', '60,40'); holds('one pixel of a draw', /fs: g = /.test(px) && /1 values|\d+ values/.test(px))
const same = run('look.mjs', 'compare', take, take); holds('a take equals itself', / 0 differ/.test(same))
console.log(bad ? `\n${bad} FAILED` : '\nall hold'); process.exit(bad ? 1 : 0)
