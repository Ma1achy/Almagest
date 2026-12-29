// Reads one frame that was taken (see README.md): node tools/debug/look.mjs COMMAND ...
import { spawnSync } from 'node:child_process'
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { Take, count, isTake, holes, picture, place, png, spot, walk } from './read.mjs'

const HELP = `DIR may also be a folder of takes
frame DIR                    every kind of step in order: how often, work, time, targets; --steps: one by one  --binds: what it binds  --all: uploads too
graph DIR                    what each step reads and writes, sizes as part of the screen, and who enlarges a smaller picture
dump DIR WHAT [STEP]         numbers of a texture or buffer by label or variable; --at x,y  --rows 0,20  --png FILE  --mip n  --layer n  --channel n  --before
check DIR                    not a number, infinite, all black: every output in order, and the first step where each fault begins
holes DIR [WHAT] [STEP]      dark holes in a target (default: the last one of the screen's shape)
follow DIR X,Y [RING]        one place of the screen through all targets in order, beside what is around it
spot DIR X,Y [RADIUS]         a star through all targets in order: its peak, and its width at half and at a tenth, in pixels of each
compare A B [WHAT] [STEP]    two takes: the first step whose output differs, and by how much; --png FOLDER  --over 1e-6`
const args = [], opt = {}, FLAGS = ['binds', 'all', 'before', 'steps']; for (let a = process.argv.slice(2); a.length;) { const x = a.shift(), k = x.slice(2); if (!x.startsWith('--')) args.push(x); else opt[k] = FLAGS.includes(k) ? true : a.shift() }
const [command, dir, ...rest] = args, say = x => console.log(x), n = x => Number.isInteger(x) && Math.abs(x) < 1e7 ? String(x) : Number(x).toPrecision(4)
if (!command || !dir) { say(HELP); process.exit(command ? 2 : 0) }
// A folder of takes: the same question to each.
if (!isTake(dir)) { const all = readdirSync(dir).filter(d => isTake(join(dir, d))).sort(); if (!all.length) { say(`${dir} holds no take`); process.exit(2) } for (const d of all) { say(`\n=== ${d}`); spawnSync(process.execPath, [process.argv[1], ...process.argv.slice(2).map(a => a === dir ? join(dir, d) : a)], { stdio: 'inherit' }) } process.exit(0) }
const T = new Take(dir), pc = x => `${+(100 * x).toPrecision(3)}%`
const size = t => t.kind === 'buffer' ? t.size < 1024 ? `${t.size} B` : t.size < 1048576 ? `${(t.size / 1024).toFixed(0)} KB` : `${(t.size / 1048576).toFixed(1)} MB` : `${t.size.slice(0, t.size[2] > 1 ? 3 : 2).join('x')} ${t.format}${t.mips > 1 ? ` ${t.mips} mips` : ''}`
const wide = t => T.shape(t)[0], share = t => T.onScreen(t) ? t.kind === 'buffer' ? ` = a picture, ${T.shape(t).slice(0, 2).join('x')}` : ` = ${+(wide(t) / T.screen[0]).toFixed(3)} of the screen` : ''
const full = b => ({ ...b, t: T.of.get(b.thing) }), outs = s => [...s.binds.filter(b => /write/.test(b.how)), ...s.targets].map(full).filter(b => b.t), ins = s => s.binds.filter(b => /read|uniform/.test(b.how)).map(full).filter(b => b.t)
const called = b => b.name && b.name !== b.t.label ? `${b.t.label} (${b.name})` : b.t.label
const work = s => s.groups ? `${s.groups.join('x')} groups` : s.indirect ? 'size chosen by the chip' : s.draws ? `${s.draws.length} draws, ${s.draws.map(d => d.args.filter(x => typeof x === 'number').slice(0, 2).join('x') || 'indirect').slice(0, 4).join(', ')}` : s.rows ? `rows ${s.rows[0]} to ${s.rows[0] + s.rows[1]}` : s.bytes ? `${s.bytes} B in ${s.times}` : ''
function screenLine() { const real = T.page.css.map(x => Math.round(x * T.page.ratio)); say(`screen ${T.screen.join('x')}; the window is ${T.page.css.join('x')} at ${T.page.ratio} = ${real.join('x')} real pixels${T.page.canvas ? `, the canvas ${T.page.canvas.join('x')}: ${pc(T.page.canvas[0] * T.page.canvas[1] / (real[0] * real[1]))} of them` : ''}`) }

/** What stood in a target before a step that only writes it is of an earlier frame. */
const stale = c => c.why === 'before' && T.step(c).binds.some(b => b.thing === c.thing && b.how === 'write')

const ACT = {
  frame() {
    screenLine()
    if (!opt.steps) {
      // Each kind of step once: how often, what it takes in all.
      const kinds = new Map(); for (const s of T.steps) { if (s.kind === 'upload' && !opt.all) continue; const k = s.name.replace(/ #\d+$/, ''), o = kinds.get(k) ?? kinds.set(k, { s, times: 0, ms: 0, timed: 0 }).get(k); o.times++; if (s.ms !== undefined) { o.ms += s.ms; o.timed++ } }
      for (const [k, o] of kinds) { say(`${String(o.s.i).padStart(5)} ${k}${o.times > 1 ? `, ${o.times} times` : ''}  [${work(o.s)}]${o.timed ? ` ${o.ms.toFixed(3)} ms${o.timed < o.times ? ` in ${o.timed} of them` : ''}` : ''}`); for (const b of outs(o.s)) say(`       -> ${called(b)} ${size(b.t)}${share(b.t)}${b.load ? ` (${b.load})` : ''}`); if (opt.binds) for (const b of o.s.binds.map(full)) if (b.how !== 'not used') say(`       @${b.group},${b.binding} ${b.how.padEnd(10)} ${b.t ? `${called(b)} ${size(b.t)}` : 'sampler'} : ${b.type ?? ''}`) }
      say(`${T.steps.length} steps in ${T.submits.length} submissions, ${1 + (T.steps.at(-1)?.tick ?? 0)} ticks of the display. --steps: one by one`)
    } else { let tick = -1, sent = 0; for (const s of T.steps) {
      if (s.tick !== tick) say(`-- tick ${tick = s.tick}`); while (sent < T.submits.length && T.submits[sent] <= s.i) if (T.submits[sent++] === s.i && s.i) say('   (sent)')
      if (s.kind === 'upload' && !opt.all) continue
      say(`${String(s.i).padStart(4)} ${s.name}  [${work(s)}]${s.ms !== undefined ? ` ${s.ms.toFixed(3)} ms` : ''}`)
      for (const b of outs(s)) say(`       -> ${called(b)} ${size(b.t)}${share(b.t)}${b.load ? ` (${b.load})` : ''}`)
      if (opt.binds) for (const b of s.binds.map(full)) if (b.how !== 'not used') say(`       @${b.group},${b.binding} ${b.how.padEnd(10)} ${b.t ? `${called(b)} ${size(b.t)}` : 'sampler'} : ${b.type ?? ''}`)
    } }
    if (T.costs?.length) { say('dearest pieces by the guard, ms:'); for (const [name, ms] of T.costs.slice(0, 20)) say(`  ${ms.toFixed(2).padStart(8)} ${name}`) }
  },
  graph() {
    screenLine(); const wrote = new Map(), sizes = new Map()
    const shown = new Set(), told = x => { if (!quiet) say(x) }; let quiet = false
    for (const s of T.steps) {
      const kind = s.name.replace(/ #\d+$/, ''); quiet = !opt.steps && shown.has(kind); shown.add(kind)
      if (s.kind === 'upload') { for (const b of s.binds) if (!wrote.has(b.thing)) wrote.set(b.thing, 'the page'); continue }
      const o = outs(s), big = Math.max(0, ...o.filter(b => T.onScreen(b.t)).map(b => wide(b.t)))
      told(`${s.i} ${s.name}`); for (const b of ins(s)) if (b.how !== 'uniform' || opt.all) told(`    reads  ${called(b)} ${size(b.t)}${share(b.t)}, from ${wrote.get(b.thing) ?? 'before this frame'}${big && T.onScreen(b.t) && wide(b.t) < big * 0.98 ? `   << ENLARGED ${(big / wide(b.t)).toFixed(2)} times each way` : ''}`)
      for (const b of o) { told(`    writes ${called(b)} ${size(b.t)}${share(b.t)}`); wrote.set(b.thing, s.i); if (T.onScreen(b.t)) { const k = T.shape(b.t).slice(0, 2).join('x'); sizes.set(k, [...sizes.get(k) ?? [], `${kind} (${called(b)})`]) } }
    }
    say('\nsizes drawn at, of the screen:'); for (const [k, l] of [...sizes].sort((a, b) => parseInt(b[0]) - parseInt(a[0]))) say(`  ${k.padEnd(10)} ${pc(k.split('x').reduce((a, b) => a * b) / T.screen[0] / T.screen[1]).padStart(6)} of the pixels: ${[...new Set(l)].slice(0, 12).join('; ')}`)
    say('(A buffer that holds a picture has no size to read; look at the groups of the step that writes it.)')
  },
  dump() {
    const list = T.find(rest[0], rest[1], opt.before ? 'before' : undefined); if (!list.length) { say(`Nothing copied fits. Copied: ${[...new Set(T.copies.map(c => T.label(c)))].join(', ')}`); process.exit(1) }
    for (const c of list.slice(0, +(opt.most ?? 8))) {
      const t = T.of.get(c.thing); say(`${T.label(c)}, ${c.why} ${c.step} ${T.step(c).name}: ${size(t)}`); if (c.missing) { say(`  not copied: ${c.missing}`); continue }
      if (t.kind === 'texture' || T.onScreen(t) && !opt.rows) {
        const img = T.image(c, +(opt.mip ?? 0), +(opt.layer ?? 0)), o = count(img.v, img.c); say(`  ${img.w}x${img.h}, ${o.nan} not a number, ${o.inf} infinite, ${pc(o.zero / o.n)} zero, from ${n(o.min)} to ${n(o.max)}`)
        if (opt.at) { const [x, y] = opt.at.split(',').map(Number), near = +(opt.near ?? 2); for (let j = y - near; j <= y + near; j++) if (j >= 0 && j < img.h) say('  ' + Array.from({ length: 2 * near + 1 }, (_, i) => x - near + i).filter(i => i >= 0 && i < img.w).map(i => `[${Array.from(img.v.subarray((j * img.w + i) * img.c, (j * img.w + i + 1) * img.c)).map(n).join(' ')}]`).join(' ')) }
        if (opt.png) { const p = picture(img, { channel: opt.channel === undefined ? undefined : +opt.channel, top: opt.top && +opt.top }), f = list.length > 1 ? opt.png.replace(/(\.png)?$/, `-${c.step}-${c.why}.png`) : opt.png; mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, png(p.rgb, p.w, p.h)); say(`  ${f} (white = ${n(p.top)})`) }
      } else {
        const v = T.leaves(c), b = T.bytes(c), [a, z] = (opt.rows ?? '0,8').split(',').map(Number); if (!v) { say('  no struct known; as f32: ' + Array.from(new Float32Array(b.buffer, 4 * a, Math.max(0, Math.min(z - a, b.length / 4 - a)))).map(n).join(' ')); continue }
        const rows = new Map(); walk(b, v.leaves, (path, x, _, i) => { if (i >= z) return false; if (i >= a) rows.set(i, [...rows.get(i) ?? [], `${path}${path ? '=' : ''}${n(x)}`]) }, v.offset); for (const [i, r] of rows) say(`  ${v.name}[${i}] ${r.join(' ')}`)
      }
    }
  },
  check() {
    const bad = new Map(), first = []; let seen = 0
    for (const c of T.copies) {
      if (c.missing || stale(c)) continue; const t = T.of.get(c.thing), s = T.step(c), was = bad.get(c.thing) ?? {}, faults = {}; let where = ''; if (/uint|sint/.test(t.format ?? '') && !T.packed(t.id)) continue
      if (t.kind === 'texture') {
        const bytes = T.bytes(c)
        for (const p of c.parts) for (let l = 0; l < p.d; l++) { const img = T.image(c, p.mip, l), o = count(img.v, img.c); if (o.nan) faults.nan = (faults.nan ?? 0) + o.nan; if (o.inf) faults.inf = (faults.inf ?? 0) + o.inf; if (o.below && T.onScreen(t)) faults.below = (faults.below ?? 0) + o.below; if (o.first >= 0 && !where) { const i = Math.floor(o.first / o.c); where = `mip ${p.mip} layer ${l} at ${i % p.w},${Math.floor(i / p.w)}` } }
        if (T.onScreen(t) && bytes.every(x => x === 0)) faults.black = 1
      } else {
        const v = T.leaves(c); if (!v) { c.missing = 'no struct known'; continue }
        walk(T.bytes(c), v.leaves, (path, x, base, i) => { if (base[0] !== 'f' || Number.isFinite(x)) return; const k = x !== x ? 'nan' : 'inf'; faults[k] = (faults[k] ?? 0) + 1; where ||= `[${i}]${path}` }, v.offset)
      }
      seen++
      for (const [k, m] of Object.entries(faults)) if (!was[k]) {
        const from = c.why === 'before' ? [] : ins(s).filter(b => bad.get(b.thing)?.[k]).map(called)
        first.push(`${{ nan: 'NOT A NUMBER', inf: 'INFINITE', below: 'below nothing (a fault only in light)', black: 'ALL ZERO' }[k]} ${c.why === 'before' ? 'already there at the first reading by' : from.length ? 'carried on by' : 'BEGINS at'} ${c.step} ${s.name}: ${T.label(c)}${T.bind(c) ? ` (${T.bind(c).name})` : ''}${k === 'black' ? '' : `, ${m} numbers${where && k !== 'below' ? `, first ${where}` : ''}`}${from.length ? `; it reads ${from.join(', ')}` : ''}`)
      }
      bad.set(c.thing, faults)
    }
    for (const l of first) say(l); const left = T.copies.filter(c => c.missing)
    say(`${seen} copies looked at, ${first.length} faults.${left.length ? ` NOT looked at: ${[...new Set(left.map(c => `${T.label(c)} (${c.missing})`))].join('; ')}` : ''}`); process.exitCode = first.some(l => /^(NOT|INF).*BEGINS/.test(l)) ? 1 : 0
  },
  holes() {
    const all = rest[0] ? T.find(rest[0], rest[1]) : T.copies.filter(c => !c.missing && c.why === 'after' && T.onScreen(T.of.get(c.thing)) && !/^depth/.test(T.of.get(c.thing).format)).slice(-1); if (!all.length) { say('No such target was copied.'); process.exit(1) }
    for (const c of all) { if (c.missing || !T.shape(T.of.get(c.thing))) continue; const img = T.image(c), l = holes(img, { depth: +(opt.depth ?? 0.05), least: +(opt.least ?? 6) }); say(`${T.label(c)} after ${c.step} ${T.step(c).name}, ${img.w}x${img.h}: ${l.length} holes`); for (const o of l.slice(0, 12)) say(`  ${o.w}x${o.h} at ${o.x},${o.y} (${o.n} pixels): inside ${n(o.inside)}, around ${n(o.around)}. follow ${((o.at[0] + .5) / img.w * T.screen[0]).toFixed(1)},${((o.at[1] + .5) / img.h * T.screen[1]).toFixed(1)}`) }
  },
  follow() {
    const [x, y] = rest[0].split(',').map(Number), u = x / T.screen[0], v = y / T.screen[1]; say(`place ${x},${y} of ${T.screen.join('x')}; ring of ${rest[1] ?? 0.03} of the height`); let begun = false
    for (const c of T.copies) {
      const t = T.of.get(c.thing); if (c.missing || stale(c) || !T.onScreen(t)) continue
      for (let l = 0; l < (c.parts[0].d ?? 1); l++) {
        const p = place(T.image(c, 0, l), u, v, +(rest[1] ?? 0.03)), sum = a => a.slice(0, 3).reduce((q, z) => q + Math.abs(z), 0), r = sum(p.here) / sum(p.around), odd = !Number.isFinite(sum(p.here)) || r < 0.1 || r > 10
        say(`${odd ? '*' : ' '} ${String(c.step).padStart(4)} ${c.why === 'before' ? 'before ' : ''}${T.label(c)}${c.parts[0].d > 1 ? ` layer ${l}` : ''} ${T.shape(t).slice(0, 2).join('x')}: here [${p.here.map(n).join(' ')}] around [${p.around.map(n).join(' ')}]${odd && !begun ? `   <<< the first that differs, ${c.why} ${T.step(c).name}` : ''}`); if (odd) begun = true
      }
    }
  },
  spot() {
    const [x, y] = rest[0].split(',').map(Number); say(`near ${x},${y} of ${T.screen.join('x')}`)
    for (const c of T.copies) { const t = T.of.get(c.thing); if (c.missing || stale(c) || !T.onScreen(t)) continue; const o = spot(T.image(c), (x + .5) / T.screen[0], (y + .5) / T.screen[1], +(rest[1] ?? 8)), two = a => a.map(z => z.toFixed(2)).join(' x '); say(`${String(c.step).padStart(4)} ${c.why} ${T.step(c).name}: ${T.label(c)} ${T.shape(t).slice(0, 2).join('x')}: ${o.peak > 1e-3 * Math.abs(o.under) ? `at ${o.x},${o.y} ${n(o.peak)} above ${n(o.under)}; half ${two(o.half)}, tenth ${two(o.tenth)}` : 'nothing'}`) }
  },
  compare() {
    const B = new Take(rest[0]), over = +(opt.over ?? 1e-6), key = (X, c, m) => { const k = `${X.step(c).name}|${X.label(c)}|${c.why}`, i = m.get(k) ?? 0; m.set(k, i + 1); return `${k}|${i}` }, m = new Map(), b = new Map(B.copies.map(c => [key(B, c, m), c])), k = new Map(); let differ = 0, same = 0, alone = 0
    const w = new RegExp(rest[1] ?? '.', 'i'), st = new RegExp(rest[2] ?? '.', 'i')
    for (const c of T.copies) {
      const o = b.get(key(T, c, k)); if (c.missing || !w.test(T.label(c)) || !st.test(T.step(c).name)) continue; if (!o || o.missing) { alone++; continue }
      const t = T.of.get(c.thing), name = `${c.step} ${T.step(c).name}: ${T.label(c)} ${c.why}`; let p, q, img
      if (t.kind === 'texture') { if (JSON.stringify(c.parts) !== JSON.stringify(o.parts)) { say(`SIZE   ${name}: ${size(t)} and ${size(B.of.get(o.thing))}`); differ++; continue } const all = X => z => { const l = []; for (const g of z.parts) for (let d = 0; d < g.d; d++) l.push(X.image(z, g.mip, d)); return l }, a = all(T)(c), e = all(B)(o), flat = l => { const f = new Float32Array(l.reduce((s, i) => s + i.v.length, 0)); let at = 0; for (const i of l) { f.set(i.v, at); at += i.v.length } return f }; img = a[0]; p = flat(a); q = flat(e) }
      else { const get = (X, z) => { const v = X.leaves(z), l = []; if (v) walk(X.bytes(z), v.leaves, (_, x) => { l.push(x) }, v.offset); else for (const x of new Uint32Array(X.bytes(z).buffer)) l.push(x); return l }; p = get(T, c); q = get(B, o); if (p.length !== q.length) { say(`SIZE   ${name}: ${p.length} and ${q.length} numbers`); differ++; continue } }
      let most = 0, sum = 0, many = 0, at = -1; for (let i = 0; i < p.length; i++) { if (p[i] === q[i] || p[i] !== p[i] && q[i] !== q[i]) continue; const d = Math.abs(p[i] - q[i]), e = d / Math.max(Math.abs(p[i]), Math.abs(q[i])); if (e <= over) continue; many++; if (at < 0) at = i; most = Math.max(most, Number.isFinite(d) ? d : Infinity); sum += d * d }
      if (!many) { same++; continue }
      const where = img && at < img.v.length ? `${Math.floor(at / img.c) % img.w},${Math.floor(at / img.c / img.w)}` : `number ${at}`
      say(`DIFFER ${name}: ${pc(many / p.length)} of the numbers, by ${n(most)} at most, ${n(Math.sqrt(sum / p.length))} rms, first ${where}${differ++ ? '' : '   <<< the first'}`)
      if (img && opt.png) { const f = join(opt.png, `${c.step}-${T.label(c).replace(/\W+/g, '-')}.png`), P = picture(img), Q = picture({ ...img, v: q }, { top: P.top }), D = picture({ ...img, v: img.v.map((x, i) => Math.abs(x - q[i])) }), all = new Uint8Array(9 * img.w * img.h); for (let y = 0; y < img.h; y++) [P, Q, D].forEach((r, i) => all.set(r.rgb.subarray(3 * y * img.w, 3 * (y + 1) * img.w), 3 * (3 * y + i) * img.w)); mkdirSync(opt.png, { recursive: true }); writeFileSync(f, png(all, 3 * img.w, img.h)); say(`       ${f}: ${basename(dir)}, ${basename(rest[0])}, what differs`) }
    }
    say(`${same} the same, ${differ} differ, ${alone} only in the first.`); process.exitCode = differ ? 1 : 0
  },
}
if (!ACT[command]) { say(HELP); process.exit(2) }
ACT[command]()
