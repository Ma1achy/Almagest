#!/usr/bin/env node
// One command for speed, quality and profile (docs/bench.md).
//
//   node tools/measure/bench.mjs run      --scenes inside,edge --moves fast,travel [--pictures] [--profile] [--heat]
//   node tools/measure/bench.mjs compare  --scenes inside --moves fast  --b root=../other/photoreal | set='{"dust":0}' | off=dust | drop=telescope
//   node tools/measure/bench.mjs report   RESULT.json ...
//
// --size 3024x1890  --frames N  --groups 8  --rest 400  --seed 1  --out DIR  --subject engine|toy  --root DIR (the build under test)  --query 'submitBudgetMs=2' (address options of that build)  --set '{"smallNebulae":false}' (its parameters)  --pieces (a paced run writes the time of each piece to pieces.jsonl)
//
// It draws with the processor unless --chip is given (tools/soft-browser.mjs): that says nothing about speed, and all about whether this works. On the chip
// each run is a stage of the order in src/app/measure/chip.ts: --stage quarter, half, full, first-ten, run, with --lane NAME; whole
// frames need GPU_WHOLE_FRAMES set to the key the refusal prints, and --seen records that somebody looked at the first ten.
// A stage ends after 5 minutes, a run after 10, whatever it is doing (tools/measure/limit.mjs); --limit MINUTES makes that shorter (a rehearsal: 60 minutes, or what is asked).
// --rehearse goes through the same order and the same guard with the processor in place of the chip.
import { build as bundle } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';
import { build } from 'vite';
import { buildId, guardPage, judge, mayStart, STOPPED } from '../gpu-safe/guard.mjs';
import { handMarch } from '../gpu-safe/hook.mjs';
import { heatHook } from './heat-hook.mjs';
import { html, text } from './report.mjs';
import { chipBrowser, findShell, softBrowser } from '../soft-browser.mjs';
import { minutesFor, outerLimit } from './limit.mjs';

const HERE = dirname(fileURLToPath(import.meta.url)), PKG = resolve(HERE, '../..'), LAB = process.env.LAB ? join(process.env.LAB, 'measure') : join(os.tmpdir(), 'measure'), t0 = Date.now();
const args = process.argv.slice(2), command = args.shift(), flag = n => { const i = args.indexOf(n); return i >= 0 && !!args.splice(i, 1); }, opt = (n, d) => { const i = args.indexOf(n); return i < 0 ? d : args.splice(i, 2)[1]; };
const say = (...a) => console.error(`[${((Date.now() - t0) / 1000).toFixed(0)} s]`, ...a);
mkdirSync(LAB, { recursive: true }); const tmp = mkdtempSync(join(os.tmpdir(), 'measure-'));
await bundle({ entryPoints: [join(PKG, 'src/app/measure/node.ts')], outfile: join(tmp, 'pure.mjs'), bundle: true, platform: 'node', format: 'esm', target: 'node20', logLevel: 'error' });
const M = await import(pathToFileURL(join(tmp, 'pure.mjs')).href), BUDGETS = JSON.parse(readFileSync(join(HERE, 'budgets.json'), 'utf8'));
const write = (dir, r) => { mkdirSync(dir, { recursive: true }); const name = join(dir, 'result.json'); writeFileSync(name, JSON.stringify(r, null, 1)); const t = text(r, M, BUDGETS); writeFileSync(join(dir, 'report.txt'), t); writeFileSync(join(dir, 'report.html'), html(r, M, BUDGETS)); return { name, t }; };

if (command === 'report') {
  for (const f of args) console.log(write(dirname(resolve(f)), M.read(readFileSync(f, 'utf8'))).t); rmSync(tmp, { recursive: true }); process.exit(0);
}
if (!['run', 'compare'].includes(command)) { console.error(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 17).join('\n')); process.exit(2); }

// ---------------------------------------------------------------- what is asked
const rehearse = flag('--rehearse'), real = flag('--chip'), chip = real || rehearse; if (real && rehearse) throw Error('--chip or --rehearse'); const subject = opt('--subject', 'engine'), scenes = M.find(opt('--scenes', 'disc,galaxy,cluster,merger,system,planet,ground,plants').split(',')), moves = opt('--moves', 'fast').split(','), [w, h] = opt('--size', chip ? '3024x1890' : '320x200').split('x').map(Number);
const frames = +opt('--frames', 0) || undefined, groups = +opt('--groups', 8), rest = +opt('--rest', chip ? 1000 : 50), seed = +opt('--seed', 1), rootA = resolve(opt('--root', PKG)), other = opt('--b', null), drive = opt('--drive', 'free');
const wantPictures = flag('--pictures'), wantProfile = flag('--profile'), wantHeat = flag('--heat'), stage = opt('--stage', null), lane = opt('--lane', process.env.GPU_LANE ?? ''), out = resolve(opt('--out', join(LAB, new Date().toISOString().replace(/[:.]/g, '-'))));
const settings = JSON.parse(opt('--set', '{}')), pieces = flag('--pieces'), query = opt('--query', ''), minutes = +opt('--minutes', 9), seen = flag('--seen'), limitMinutes = +opt('--limit', 0) || undefined, keep = opt('--keep', null)?.split(',').map(Number), swaps = opt('--switches', wantProfile ? 'all' : ''), sizes = opt('--sizes', wantProfile ? '0.5,0.7,1' : '');
if (args.length) throw Error(`not understood: ${args.join(' ')}`); for (const m of moves) if (!M.MOVES[m]) throw Error(`no move '${m}'; there are ${Object.keys(M.MOVES).join(', ')}`);
const B = other && (([k, v]) => ({ kind: k, value: v }))([other.slice(0, other.indexOf('=')), other.slice(other.indexOf('=') + 1)]); if (command === 'compare' && !['root', 'set', 'off', 'drop'].includes(B?.kind)) throw Error('compare needs --b root=DIR, set=JSON, off=NAME or drop=MODULE');
const rootB = B?.kind === 'root' ? resolve(B.value) : rootA;

// ---------------------------------------------------------------- the machine
const run = (c, a) => { try { return execFileSync(c, a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1e8 }).trim(); } catch { return ''; } };
/** The system's own word, where it has one: it needs no work on the chip. Elsewhere null, and the probes must do. */
const ioreg = () => process.platform === 'darwin' ? run('ioreg', ['-r', '-c', 'IOAccelerator', '-d', '1']) : '';
const use = () => { const m = /"Device Utilization %"=(\d+)/.exec(ioreg()); return m ? +m[1] : null; }, gpuName = () => /"model" = "([^"]+)"/.exec(ioreg())?.[1] ?? null;
async function useBefore() { const v = []; for (let k = 0; k < 8; k++) { const u = use(); if (u === null) return null; v.push(u); await new Promise(r => setTimeout(r, 400)); } return M.median(v); }
const about = root => ({ commit: run('git', ['-C', root, 'rev-parse', 'HEAD']) || null, dirty: run('git', ['-C', root, 'status', '--porcelain', '--', '.']) !== '' });

// ---------------------------------------------------------------- builds and pages
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.css': 'text/css' }, servers = [];
async function make(root, name, more = []) {
  const dist = join(tmp, `dist-${name}`);
  // Names stay whole, so memory can be told by its owner. The guard's hook is in every build: a probe holds for one build only.
  await build({ root: HERE, configFile: false, envFile: false, logLevel: 'error', cacheDir: join(tmp, `vite-${name}`), publicDir: existsSync(join(root, 'public')) ? join(root, 'public') : false, plugins: [handMarch(), ...more],
    resolve: { alias: [{ find: /^\/@measure\//, replacement: `${join(PKG, 'src/app/measure')}/` }, { find: /^@engine\//, replacement: `${realpathSync(join(root, 'src'))}/` }] }, define: { __ALMAGEST_VERSION__: JSON.stringify('measure'), __ALMAGEST_BUILD_SOURCE__: JSON.stringify({ mode: 'build', commit: null, dirty: null }) },
    worker: { format: 'es' }, build: { target: 'es2022', outDir: dist, emptyOutDir: true, minify: false, rollupOptions: { input: join(HERE, 'page.html') } } });
  const server = createServer((q, a) => { const p = decodeURIComponent((q.url ?? '/').split('?')[0]), f = join(dist, p); if (!f.startsWith(dist) || !existsSync(f) || !extname(f)) { a.writeHead(p === '/favicon.ico' ? 204 : 404).end(); return; }
    // An isolated page has a finer clock.
    a.writeHead(200, { 'Content-Type': TYPES[extname(f)] ?? 'application/octet-stream', 'Cache-Control': 'no-store', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cross-Origin-Resource-Policy': 'same-origin' }).end(readFileSync(f)); });
  await new Promise((yes, no) => server.once('error', no).listen(0, '127.0.0.1', yes)); servers.push(server); return { name, root, url: `http://127.0.0.1:${server.address().port}/page.html`, id: buildId(dist), ...about(root) };
}
const quiet = ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--enable-unsafe-webgpu', '--enable-webgpu-developer-features', '--disable-crash-reporter'];
let browser, code = 0, callOff = () => {}; const notes = [];
const close = async () => { await browser?.close().catch(() => {}); for (const s of servers) s.close(); rmSync(tmp, { recursive: true, force: true }); };
for (const s of ['SIGINT', 'SIGTERM', 'SIGALRM']) process.on(s, () => { void close().finally(() => process.exit(143)); });

try {
  const before = real ? await useBefore() : null, load0 = os.loadavg()[0];
  findShell(); if (real) mayStart(); // refused before the build, not after it
  say(`build ${subject}`); const builds = [await make(rootA, 'a')]; if (rootB !== rootA) builds.push(await make(rootB, 'b'));
  // ---- the order on the chip
  const key = [lane, scenes.map(s => s.id), moves, `${w}x${h}`, builds.map(b => b.id), about(PKG).commit, B ? other : ''].join(' | '), book = chip && process.env.GPU_STOP_FILE ? `${process.env.GPU_STOP_FILE}-stages` : null;
  const stages = book && existsSync(book) ? readFileSync(book, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
  const slack = real ? 1 : 100, ten = stages.filter(x => x.key === key && x.stage === 'first-ten').at(-1); if (seen) { if (!ten) throw Error('not run: there are no first ten frames to have looked at'); const noted = { ...ten, seen: true, utc: new Date().toISOString() }; appendFileSync(book, JSON.stringify(noted) + '\n'); stages.push(noted); say('noted: the first ten were looked at'); }
  const history = JSON.parse(existsSync(join(LAB, 'probes.json')) ? readFileSync(join(LAB, 'probes.json'), 'utf8') : '{}'), gpu = real ? gpuName() : 'software adapter', probes = []; let how = { pace: 'whole', stopMs: Infinity }, scale = 1, n = frames;
  if (chip) {
    if (!M.STAGES.includes(stage)) throw Error(`on the chip a run is one of ${M.STAGES.join(', ')}: --stage`);
    how = M.mayRun({ stage, key, before: stages, agreed: process.env.GPU_WHOLE_FRAMES ?? null, chip: before !== null && before <= 15 ? 'clean' : 'contended', want: command === 'compare' ? 'compare' : 'numbers', framesInABlock: frames ?? 60, restMs: rest }, slack);
    scale = M.SCALE[stage]; if (stage === 'first-ten') n = 10;
  }
  // Nothing opens the chip before the order above has let the stage through. Both launchers look at the adapter and refuse the wrong kind.
  if (chip) callOff = outerLimit(real ? minutesFor(stage, limitMinutes) : limitMinutes ?? 60, { close }); // the processor takes minutes for what the chip does in seconds
  browser = await (real ? chipBrowser : softBrowser)(chromium, { args: quiet });

  const W = Math.round(w * scale), H = Math.round(h * scale), errors = [], states = [];
  async function open(b, tap) {
    const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 }); page.setDefaultTimeout(0);
    page.on('pageerror', e => errors.push(e.message.slice(0, 500))); page.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) { errors.push(m.text().slice(0, 500)); say('page:', m.text().slice(0, 300)); } });
    await page.exposeFunction('measureSave', (name, s) => { const f = join(out, name); if (!f.startsWith(out)) throw Error('outside'); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, Buffer.from(s, 'base64')); });
    // The processor needs longer to start than the app gives a graphics chip (tools/compile-wgsl.mjs does the same).
    if (!real) await page.addInitScript(() => { const wait = window.setTimeout; window.setTimeout = (f, ms, ...a) => wait(f, ms === 15000 ? 36e5 : ms, ...a); });
    if (chip) { const state = await guardPage(page, { pace: how.pace === 'paced', limit: M.LIMITS.pieceMs * slack, stop: how.stopMs, lane, job: key, build: b.id, probing: stage === 'quarter' ? .25 : stage === 'half' ? .5 : false, march: subject === 'engine', piece: pieces ? (what, ms, compiled) => { mkdirSync(out, { recursive: true }); appendFileSync(join(out, 'pieces.jsonl'), JSON.stringify([what, ms, compiled]) + '\n'); } : null }); states.push(state); }
    await page.goto(b.url + (b.name === 'a' && query ? '?' + query : '')); await page.waitForFunction(() => window.measureOpen); await page.evaluate(async o => { await window.measureOpen(o); }, { subject, width: W, height: H, tap, offscreen: !real && how.pace !== 'paced' }); if (b.name === 'a' && Object.keys(settings).length) await page.evaluate(p => measure.settings(p), settings); return page;
  }
  say(`open at ${W} x ${H}`); const a = await open(builds[0], wantProfile || B?.kind === 'drop'), info = await a.evaluate(() => measure.about()), pages = { A: a, B: builds[1] ? await open(builds[1], wantProfile) : a };
  const started = wantProfile ? await a.evaluate(() => measure.started()) : [];
  const probe = async () => { if (how.pace === 'paced') return; const p = await a.evaluate(() => measure.probe()); probes.push(p); };
  const left = () => minutes * 60000 - (Date.now() - t0);

  // ---- arms
  const settle = async p => { const s = await p.evaluate(() => measure.settle(120000)); if (s === null) notes.push('a picture did not settle in two minutes'); };
  let arm = null; const into = async (x, b = B) => { if (x === arm) return; arm = x; const p = pages[x]; if (b?.kind === 'root') { await p.bringToFront(); return; }
    if (b?.kind === 'set') { await p.evaluate(v => measure.settings(v), x === 'B' ? JSON.parse(b.value) : {}); await settle(p); } if (b?.kind === 'off') { await p.evaluate(([n, on]) => measure.turn(n, on), [b.value, x === 'A']); await settle(p); } if (b?.kind === 'drop') await p.evaluate(m => measure.drop(m), x === 'B' ? b.value : null); };
  const drawOne = (p, o) => p.evaluate(v => measure.block(v), { drive, stopMs: Number.isFinite(how.stopMs) ? how.stopMs : undefined, frames: n, ...o });
  const numbers = raw => { const cost = M.finite(raw.cost), all = cost.length ? cost : M.finite(raw.latency); return { cost: M.spread(raw.cost), fps: M.fpsSummary(all), latency: M.spread(raw.latency), cpu: M.spread(raw.cpu), gpu: M.spread(raw.gpu), misses: [60, 120].map(hz => M.misses(all, hz, drive === 'display' ? 2 : 0)), longestStallMs: all.length ? M.round(Math.max(...all)) : null, drawn: raw.drawn, asked: raw.cost.length }; };
  const defaultParts = raw => { if (!raw) return null; const cpu = M.spread(raw.cpu), gpu = M.spread(raw.gpu); if (!cpu && !gpu) return null; return { ...(cpu ? { processor: cpu.p50 } : {}), ...(gpu ? { chip: gpu.p50 } : {}) }; };
  const record = (s, m, x, g, raw, extra = {}) => ({ id: [s.id, m, x, g].filter(v => v !== null).join('/'), scene: s.id, address: s.number ?? '', move: m, arm: x, group: g, build: x === 'B' ? other : 'a', settings: x === 'B' && B.kind === 'set' ? JSON.parse(B.value) : {}, size: { width: W, height: H }, drawnSize: { width: W, height: H }, drive, pace: how.pace, status: raw?.hidden ? 'void' : 'ok', why: raw?.hidden ? 'the page was hidden' : null,
    frames: raw ? numbers(raw) : null, load: null, partsMs: defaultParts(raw), stillLoading: [], memory: null, uploads: null, quality: null, counters: null, raw: raw ? { cost: raw.cost.map(r3), latency: raw.latency.map(r3), cpu: raw.cpu.map(r3), gpu: raw.gpu.map(r3), upload: [] } : null, ...extra }), r3 = v => v === null ? null : M.round(v);
  const runs = [], compares = [], profiles = []; let overhead = null, hot = null; const stepMs = info.stepMs, contended = () => M.contention({ probes, history: history[hkey()], useBefore: before }).state !== 'clean', hkey = () => `${gpu} | ${browser.version().split('.')[0]} | ${probes[0]?.units ?? 0}`;
  /** Turns of two arms on the frames of one move. */
  async function versus(s, m, b, count, sm = {}) { const blocks = [], raws = []; let took = 0;
    for (const t of M.turns(count, seed, rest)) { if (left() < 3 * took) { notes.push(`${s.id}/${m} against ${b.kind} ${b.value}: stopped for time after ${blocks.length} of ${4 * count} blocks`); break; } const at = Date.now(); await into(t.arm, b); const raw = await drawOne(pages[t.arm], { move: m, restMs: Math.max(t.restMs, chip && contendedNow() ? M.LIMITS.sharedRestMs : 0), ...sm }); took = Math.max(took, Date.now() - at); blocks.push({ group: t.group, arm: t.arm, costs: raw.cost.map(v => v ?? NaN) }); raws.push({ t, raw }); if (blocks.length % 4 === 0) await probe(); }
    await into('A', b); return { raws, result: M.compare(blocks, { stepMs, contended: contended() }) }; }
  const contendedNow = () => before === null || before > 15;

  for (const s of scenes) {
    say(`load ${s.id}`); const load = {}; let why = null; for (const x of builds[1] ? ['A', 'B'] : ['A']) { load[x] = await pages[x].evaluate(id => measure.load(id), s.id); why ??= load[x].why; } arm = 'A';
    if (why) { say(`${s.id}: ${why}`); for (const m of moves) runs.push({ ...record(s, m, null, null, null), status: 'not ready', why }); continue; }
    const loaded = { firstMs: load.A.firstMs, settledMs: load.A.settledMs }; await probe();
    for (const m of moves) try {
      if (how.pace === 'paced') { // no frame times exist here: pieces, counters and pictures
        const t = await a.evaluate(async v => { await measure.settle(120000); const t = performance.now(); await measure.block({ ...v, frames: 1, drive: 'free', inFlight: 1 }); await paced.idle(); return performance.now() - t; }, { move: m, frames: 1 }), costs = await a.evaluate(() => paced.costs(true)), dearest = Math.max(0, ...costs.map(c => c[1])); say(`${s.id}/${m}: a frame in pieces ${t.toFixed(0)} ms, dearest piece ${dearest.toFixed(1)} ms`);
        if (scale < 1) judge(costs, scale, { limit: M.LIMITS.pieceMs * slack, state: states[0] }); appendFileSync(book, JSON.stringify({ stage, key, dearestPieceMs: M.round(dearest, 1), frameMs: M.round(t, 0), utc: new Date().toISOString() }) + '\n'); notes.push(`${s.id}/${m}, ${stage}: a frame in pieces ${t.toFixed(0)} ms, dearest piece ${dearest.toFixed(1)} ms`);
        const drawnSize = await a.evaluate(() => measure.drawnSize()), afterLoad = await a.evaluate(() => measure.loading()), still = [...new Set([...(load.A.stillLoading ?? []), ...afterLoad])].sort();
        runs.push(record(s, m, null, null, null, { drive: 'replay', drawnSize, stillLoading: still, load: loaded, counters: await a.evaluate(() => measure.counters()), memory: await a.evaluate(() => measure.memory()), quality: wantPictures ? await a.evaluate(([m, d, o]) => measure.pictures(m, d, o), [m, `${s.id}/a`, { frames, keep }]) : null })); continue;
      }
      if (command === 'compare') {
        say(`${s.id}/${m}: ${groups} groups against ${other}`); const v = await versus(s, m, B, groups), q = {}; const drawnSize = await a.evaluate(() => measure.drawnSize()), still = [...new Set([...(load.A.stillLoading ?? []), ...await a.evaluate(() => measure.loading())])].sort();
        for (const { t, raw } of v.raws) runs.push(record(s, m, t.arm, t.group, raw, { drawnSize, stillLoading: still }));
        if (wantPictures) for (const x of ['A', 'B']) { await into(x); q[x] = await pages[x].evaluate(([m, d, o]) => measure.pictures(m, d, o), [m, `${s.id}/${x.toLowerCase()}`, { frames, keep }]); runs.push(record(s, m, x, null, null, { drive: 'replay', drawnSize, stillLoading: still, quality: q[x] })); } await into('A');
        const line = z => z ? z.moving ?? z.still : null; compares.push({ scene: s.id, move: m, a: 'a', b: other, ...v.result, quality: { a: line(q.A), b: line(q.B) } }); say(`${s.id}/${m}: ${v.result.typical.word}, ${v.result.typical.percent} % (${v.result.typical.lo} to ${v.result.typical.hi})`); continue;
      }
      say(`${s.id}/${m}`); if (wantProfile) await a.evaluate(() => measure.listen('none')); const raw = await drawOne(a, { move: m, restMs: rest }); await probe();
      const drawnSize = await a.evaluate(() => measure.drawnSize()), still = [...new Set([...(load.A.stillLoading ?? []), ...await a.evaluate(() => measure.loading())])].sort();
      const r = record(s, m, null, null, raw, { drawnSize, stillLoading: still, load: loaded, memory: await a.evaluate(() => measure.memory()) }); runs.push(r);
      if (wantPictures) { say('  pictures'); r.quality = await a.evaluate(([m, d, o]) => measure.pictures(m, d, o), [m, `${s.id}/a`, { frames, keep }]); }
      if (!wantProfile) continue;
      say('  profile'); await a.evaluate(() => measure.listen('stamps')); r.counters = await a.evaluate(() => measure.counters()); const p = await a.evaluate(([m, v]) => measure.profile(m, v), [m, { frames, stopMs: Number.isFinite(how.stopMs) ? how.stopMs : undefined }]); r.uploads = { perFrame: M.spread(p.uploads), by: p.by }; r.raw.upload = p.uploads;
      if (p.modules.length) r.partsMs = Object.fromEntries(p.modules.map(l => [l.name, l.span.p50]));
      const split = await a.evaluate(([m, v]) => measure.profile(m, v), [m, { frames: Math.min(frames ?? 60, 20), split: true, stopMs: Number.isFinite(how.stopMs) ? how.stopMs : undefined }]); await a.evaluate(() => measure.listen('count'));
      const prof = { scene: s.id, move: m, size: { width: W, height: H }, frames: raw.cost.length, account: p.account, passes: [...p.passes, ...split.passes.filter(l => !p.passes.some(q => q.name === l.name)).map(l => ({ ...l, name: `alone: ${l.name}` }))], modules: p.modules, timeline: p.timeline, cpu: p.cpu, bursts: [...started.map(b => ({ ...b, cause: `${b.cause}, at the start` })), ...p.bursts], counters: { ...p.counters, ...r.counters }, stamped: p.stamped, dropped: p.dropped, stampNs: p.stampNs, switches: [], sizes: [], perMegapixelMs: null, fixedMs: null, heat: null }; profiles.push(prof);
      const names = await a.evaluate(() => measure.switches()), off = swaps === 'all' ? names.map(x => ['off', x.name]) : swaps.split(',').filter(Boolean).map(x => names.some(y => y.name === x) ? ['off', x] : ['drop', x]); if (swaps === 'all') for (const q of p.modules.slice(0, 6)) if (q.name !== 'other') off.push(['drop', q.name]);
      for (const [kind, value] of off) { if (left() < 60000) { notes.push(`${s.id}/${m}: no time left to turn off ${value}`); continue; } say(`  without ${value}`); arm = 'A'; const v = await versus(s, m, { kind, value }, M.LEAST_GROUPS, { frames: Math.min(n ?? 60, 30) }), B = v.raws.filter(x => x.t.arm === 'B').flatMap(x => M.finite(x.raw.cost)); prof.switches.push({ name: value, how: kind === 'off' ? 'setting' : 'dropped passes', frameMs: B.length ? M.round(M.median(B)) : null, verdict: v.result.typical }); }
      if (sizes) { const f = sizes.split(',').map(Number); for (const k of [...f, ...f.toReversed()]) { if (left() < 60000) break; await a.evaluate(([w, h]) => measure.size(w, h), [Math.round(W * k), Math.round(H * k)]); await settle(a); const c = M.finite((await drawOne(a, { move: m, frames: Math.min(n ?? 60, 30) })).cost); if (c.length) prof.sizes.push({ width: Math.round(W * k), height: Math.round(H * k), medianMs: M.round(M.median(c)) }); } await a.evaluate(([w, h]) => measure.size(w, h), [W, H]); await settle(a);
        if (new Set(prof.sizes.map(x => x.width)).size > 1) { const l = M.line(prof.sizes.map(x => [x.width * x.height / 1e6, x.medianMs])); prof.perMegapixelMs = M.round(l.slope); prof.fixedMs = M.round(l.fixed); } }
      if (wantHeat) { say('  heat view'); if (!hot) hot = subject === 'toy' ? a : await open(await make(rootA, 'heat', [heatHook()]), false); if (hot !== a) await hot.evaluate(id => measure.load(id), s.id); prof.heat = await hot.evaluate(async ([m, d]) => { return measure.heatAt(m, d); }, [m, `${s.id}/${m}`]); }
      if (!overhead && left() > 60000) { say('  the instrument itself'); const cost = async (from, to) => { const blocks = []; for (const t of M.turns(M.LEAST_GROUPS, seed, 50)) { await a.evaluate(x => measure.listen(x), t.arm === 'A' ? from : to); blocks.push({ group: t.group, arm: t.arm, costs: (await drawOne(a, { move: m, frames: Math.min(n ?? 60, 30) })).cost.map(v => v ?? NaN) }); } return M.compare(blocks, { stepMs, contended: contended() }).typical; }; overhead = { off: await cost('none', 'count'), stamps: await cost('none', 'stamps') }; }
      await a.evaluate(() => measure.listen('none'));
    } catch (e) { code = 1; say(`${s.id}/${m} failed: ${e.message.slice(0, 400)}`); runs.push({ ...record(s, m, null, null, null), status: 'failed', why: e.message.slice(0, 400) }); if (/Stopped|stopped|limit|device/i.test(e.message)) break; }
  }
  if (chip && stage === 'first-ten' && !code) appendFileSync(book, JSON.stringify({ stage, key, dearestPieceMs: 0, frameMs: Math.max(...runs.map(r => r.frames?.longestStallMs ?? 0)), utc: new Date().toISOString() }) + '\n');
  for (const s of states) await s.finish?.();
  const c = M.contention({ probes, history: history[hkey()], useBefore: before });
  // Only a free chip teaches what its best time is; a better time is always true.
  if (c.bestMs !== null && c.bestMs < (history[hkey()]?.bestMs ?? Infinity)) writeFileSync(join(LAB, 'probes.json'), JSON.stringify({ ...history, [hkey()]: { bestMs: c.bestMs } }, null, 1));
  const result = { schema: M.SCHEMA, version: M.VERSION, id: `${builds[0].commit?.slice(0, 10) ?? 'no commit'}-${new Date(t0).toISOString()}`, at: new Date(t0).toISOString(), seconds: Math.round((Date.now() - t0) / 1000), scenes: M.SCENE_SET,
    machine: { gpu: gpu ?? info.description ?? info.architecture, adapter: real ? 'hardware' : 'software', vendor: info.vendor, architecture: info.architecture, os: `${os.platform()} ${os.release()}`, browser: browser.version(), cores: info.cores, load: [M.round(load0, 1), M.round(os.loadavg()[0], 1)], dpr: info.dpr, refreshHz: info.refreshHz === null ? null : M.round(info.refreshHz, 1), features: info.features },
    clock: { pageMs: M.round(info.stepMs, 4), stampNs: profiles.find(p => p.stampNs)?.stampNs ?? null }, builds: builds.map(b => ({ name: b.name, commit: b.commit, dirty: b.dirty })), chip: { ...c, useBefore: before }, runs, compares, profiles, overhead, notes: [...notes, ...new Set(errors)] };
  const f = M.faults(result); if (f.length) { code = 1; say('the result does not keep to its own form:', f.slice(0, 8)); } const o = write(out, result); console.log(o.t); say(`written: ${o.name}`);
} catch (e) { code = /not run|REFUSED|STOP/.test(e.message) ? STOPPED : 1; console.error(e.message); if (code === 1) console.error(e.stack); } finally { await close(); callOff(); }
process.exit(code);
