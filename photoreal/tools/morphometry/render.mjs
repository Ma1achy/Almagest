// Draw the engine's own population for the measuring rig. Run from photoreal.
//   node render.mjs --plan CONDITIONS.json PLAN.jsonl COUNT SEED [near]   (no browser)
//   node render.mjs BUILD PLAN.jsonl DIR SECONDS [PATCH.json]      (one GPU slot, resumable; BUILD by vite.config.mjs)
// CONDITIONS.json: [{id, mag, fwhm, sky}] of real galaxies. Each draw takes one real galaxy's
// r magnitude, so the selection is the same by construction; distance follows from the light.
// Each draw leaves DIR/ID.scene.f32 (i, r, g; 512 x 512 at 0.198"; galaxy alone, no blur, no
// noise: stamp.py puts it on a real sky); every fourth also DIR/ID.engine.f32 (256 x 256 at
// 0.396", the engine's own camera, sky and noise). `near` puts isolated discs with arms or bars at 8 to 20 Mpc
// and frames 12 scale lengths, beside the few well resolved real pictures.
import {build} from 'esbuild';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync} from 'node:fs';
import {mkdir, readFile, rename, writeFile} from 'node:fs/promises';
import {basename, extname, join, normalize} from 'node:path';
import {createServer} from 'node:http';
import {buildId, guardPage, judge, mayStart} from '../gpu-safe/guard.mjs';
import {wgslSkeleton} from '../wgsl-skeleton.mjs';

const args = process.argv.slice(2);

async function plan([conditions, out, count, seed, near]) {
  const bundle = await build({stdin: {resolveDir: process.cwd(), contents: `
    export {generateSurpriseGalaxy} from './src/photometric/surprise';
    export {galaxyInput} from './src/photometric/physics/galaxy-model';
    export {GalaxyPotential} from './src/photometric/physics/potential';
    export {luminosityDistanceMpc} from './src/photometric/scene/cosmology';`},
    bundle: true, platform: 'node', format: 'esm', write: false, loader: {'.wgsl': 'text'}});
  const {generateSurpriseGalaxy, luminosityDistanceMpc, galaxyInput, GalaxyPotential} =
    await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
  const real = JSON.parse(await readFile(conditions, 'utf8'));
  const lines = [], left = {};
  const drop = why => { left[why] = (left[why] ?? 0) + 1; };
  for (let i = 0; lines.length < Number(count); i++) {
    let state = (Number(seed) + Math.imul(i + 1, 2654435761)) >>> 0;
    const key = state;
    const rand = () => ((state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 2 ** 32);
    const d = generateSurpriseGalaxy(rand), p = d.params;
    if (p.subjectMode === 'star' || p.subjectMode === 'artefact') { drop('not a galaxy'); continue; }
    if (d.obsPatch.enableLensing || p.placements) { drop('lens or group'); continue; }
    if (near) {
      if (p.mergerActive || p.bulge > .7 || p.irregularMode || p.collisionalRing || !(p.arms || p.bar > .3)) { drop('not a calm disc'); continue; }
      const z = .002 + .003 * rand(), kpc = luminosityDistanceMpc(z) * 1000 / (1 + z) ** 2;
      const rd = new GalaxyPotential(galaxyInput(p)).rd;
      d.camera.inclDeg = Math.acos(.45 + .55 * rand()) * 180 / Math.PI;
      lines.push({id: `n${seed}-${i}`, key, preset: d.baseScenario.id, params: p, camera: d.camera, redshiftZ: z, rd,
        scale: 12 * rd / 512 / kpc * 206265});
      // The same galaxy far away: structure must survive the distance (convergence.py).
      if (lines.length < 16) lines.push({...lines.at(-1), id: `c${seed}-${i}`, redshiftZ: .05, scale: .198});
      continue;
    }
    const r = real[Math.floor(rand() * real.length)];
    const absolute = 4.65 - 2.5 * Math.log10(p.intrinsicLum1e6LsunR * 1e6);
    let lo = 0, hi = 1;
    for (let k = 0; k < 40; k++) {
      const z = (lo + hi) / 2;
      // Dust and the redshifted band are not in this guess; the measured magnitude decides.
      if (absolute + 5 * Math.log10(luminosityDistanceMpc(z) * 1e5) > r.mag) hi = z; else lo = z;
    }
    if (hi > .3 || hi < .003) { drop('outside z .003 to .3'); continue; }
    lines.push({id: `${seed}-${i}`, key, preset: d.baseScenario.id, params: p, camera: d.camera,
      redshiftZ: hi, engine: lines.length % 4 === 0, aim: true, target: r.mag, fwhm: r.fwhm, sky: r.sky, like: r.id});
  }
  await writeFile(out, lines.map(l => JSON.stringify(l) + '\n').join(''));
  console.log(lines.length, 'draws; left out', left);
}

// The graphics chip is shared: short submissions, every march cut, a quarter and half size first, an end at the
// first lost device (tools/gpu-safe). SOFTWARE=1 tries all of it on the processor, with the long marches emptied.
async function emptyMarches(page) {
  await page.addInitScript(`globalThis.__skeleton = ${wgslSkeleton.toString()};`);
  await page.addInitScript(() => {
    const wait = window.setTimeout; window.setTimeout = (f, ms, ...a) => wait(f, ms === 15000 ? 9e5 : ms, ...a);
    const D = GPUDevice.prototype, make = D.createShaderModule, sources = new WeakMap();
    D.createShaderModule = function (d) { const m = make.call(this, d); sources.set(m, d.code); return m; };
    for (const name of ['createComputePipeline', 'createComputePipelineAsync']) { const real = D[name]; D[name] = function (d) {
      const source = sources.get(d.compute.module), entry = d.compute.entryPoint ?? /@compute[\s\S]*?fn\s+(\w+)/.exec(source ?? '')?.[1];
      const s = source && d.layout !== 'auto' ? globalThis.__skeleton(source, entry) : null;
      if (s && s.calls > 6000) d = {label: d.label, layout: d.layout, compute: {...d.compute, module: make.call(this, {code: s.code}), entryPoint: entry, constants: undefined}};
      return real.call(this, d); }; }
  });
}

// Petrosian magnitude and half-light radius (pixels of the frame) of the r plane, as measure.py takes them (circles,
// light within 1.5 radii), before blur and noise.
function light(b64, n) {
  const a = new Float32Array(Uint8Array.from(Buffer.from(b64, 'base64')).buffer).subarray(n * n, 2 * n * n), ring = new Float64Array(n), area = new Float64Array(n);
  let sx = 0, sy = 0, s = 0;
  for (let i = 0; i < n * n; i++) { s += a[i]; sx += a[i] * (i % n); sy += a[i] * Math.floor(i / n); }
  for (let i = 0; i < n * n; i++) { const r = Math.floor(Math.hypot(i % n - sx / s, Math.floor(i / n) - sy / s)); if (r < n) { ring[r] += a[i]; area[r]++; } }
  let L = 0, A = 0, rp = n;
  const within = [];
  for (let r = 0; r < n; r++) { L += ring[r]; A += area[r]; within.push(L); if (rp === n && r > 1 && area[r] && ring[r] / area[r] < .2 * L / A) rp = r; }
  const all = within[Math.min(n - 1, Math.round(1.5 * rp))], k = within.findIndex(l => l >= all / 2), below = k > 0 ? within[k - 1] : 0;
  return {mag: 22.5 - 2.5 * Math.log10(all), rhalf: k + (all / 2 - below) / (within[k] - below)};
}
/** A 256 px scene as the 512 px one of the same field, for the same measuring path: each pixel in four. */
function doubled(b64) {
  const a = new Float32Array(Uint8Array.from(Buffer.from(b64, 'base64')).buffer), b = new Float32Array(4 * a.length);
  for (let c = 0; c < 3; c++) for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) b[(c * 512 + y) * 512 + x] = a[(c * 256 + (y >> 1)) * 256 + (x >> 1)] / 4;
  return Buffer.from(b.buffer);
}

// One probe stands for a class of draws alike in size and settings: its likely dearest, by a guess from the plan.
// The guard watches every submission of the others all the same.
function dearest(all) {
  const near = d => -Math.log(d.redshiftZ), pick = f => all.filter(f).sort((a, b) => near(b) - near(a))[0];
  return [...new Set([pick(() => true), pick(d => d.params.mergerActive), pick(d => (d.params.dust ?? 0) > .6 && !d.params.mergerActive)])].filter(Boolean);
}

const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm'};
function serve(dir) {
  const server = createServer(async (q, r) => {
    const name = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname));
    try { const body = await readFile(join(dir, name)); r.writeHead(200, {'content-type': TYPES[extname(name)] ?? 'application/octet-stream'}).end(body); }
    catch { r.writeHead(404).end(); }
  });
  return new Promise(yes => server.listen(0, '127.0.0.1', () => yes(server)));
}

async function draw([dist, list, dir, seconds, patchFile]) {
  mayStart();
  const {chromium} = await import('playwright'), software = !!process.env.SOFTWARE;
  const start = Date.now(), limit = Number(seconds) * 1000;
  if (!(limit > 0 && limit <= 520000)) throw Error('seconds in (0, 520]');
  const patch = patchFile ? JSON.parse(await readFile(patchFile, 'utf8')) : {};
  await mkdir(dir, {recursive: true});
  const all = (await readFile(list, 'utf8')).trim().split('\n').map(l => JSON.parse(l)).map(d => ({...d, params: {...d.params, ...patch.params}}));
  const todo = all.filter(d => !existsSync(join(dir, d.id + '.json')));
  if (!todo.length) return console.log('nothing left');
  // The probe's name holds the plan and its changes, so other settings need a probe of their own.
  const build = buildId(dist), job = `${basename(dir)} ${createHash('sha256').update(JSON.stringify(all)).digest('hex').slice(0, 8)}`;
  const server = await serve(dist), url = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--disable-breakpad',
    ...(software ? ['--use-webgpu-adapter=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=metal'])]});
  process.on('SIGALRM', () => browser.close().finally(() => process.exit(142)));
  const open = async probing => {
    const page = await browser.newPage({viewport: {width: 512, height: 512}});
    const guard = await guardPage(page, {lane: 'galaxy-fit', job, build, probing, ...(software && {limit: 1e9, stop: 1e9})});
    if (software) await emptyMarches(page);
    page.on('pageerror', e => console.error('page:', e.message));
    page.on('console', m => m.type() === 'error' && !m.text().includes('404') && console.error('console:', m.text().slice(0, 300)));
    // No display frames between the readbacks.
    await page.addInitScript(() => { window.requestAnimationFrame = () => 0;
      const ask = GPUAdapter.prototype.requestDevice; // kept for ping() below
      GPUAdapter.prototype.requestDevice = async function (...a) { return window.__device = await ask.apply(this, a); }; });
    await page.goto(url + '/headless.html?submitBudgetMs=50');
    await guard.race(page.waitForFunction(() => !!window.__galaxySession, null, {timeout: software ? 500000 : 150000, polling: 100}));
    /** What the least work takes on the chip now: middle and longest of nine, in ms. It goes through the guard too. */
    const ping = () => guard.race(page.evaluate(async () => {
      const d = window.__device, b = d.createBuffer({size: 16, usage: GPUBufferUsage.COPY_DST}), ms = [];
      for (let i = 0; i < 9; i++) { const e = d.createCommandEncoder(), t = performance.now(); e.clearBuffer(b); d.queue.submit([e.finish()]); await d.queue.onSubmittedWorkDone(); ms.push(performance.now() - t); }
      b.destroy(); ms.sort((a, b) => a - b); return {middle: ms[4], longest: ms[8]};
    }));
    const take = (size, scale, stage) => guard.race(page.evaluate(o => window.__galaxySession.readback(o), {width: size, height: size, pixelScaleArcsec: scale, stage}));
    const set = d => page.evaluate(d => {
      const v = window.__galaxySession;
      v.setScene({preset: d.preset, params: d.params});
      const quiet = {enableLensing: false, enableDeepField: false, enableForegroundStars: false, cirrusStrength: 0};
      v.setInstrument({surveyPreset: 'sdss_gri', obs: {cameraPreset: 'sdss_2p5m', viewSurveyMode: 'sdss',
        redshiftZ: d.redshiftZ, skyMagArcsec2: 20.1, exposureProgram: undefined, autoExposure: false,
        exposureTimeSec: 54, stackCount: 1, freezeDetectorNoise: true, detectorFrame: d.key % 65536, ...quiet}});
      v.setCamera(d.camera);
    }, d);
    // The engine's own camera, with sky and stars, on every fourth.
    const camera = async size => {
      await page.evaluate(() => window.__galaxySession.setInstrument({obs: {enableDeepField: true, enableForegroundStars: true, cirrusStrength: .15}}));
      return take(size, .396 * 256 / size, 'calibrated');
    };
    return {page, guard, take, set, camera, ping};
  };
  try {
    // The guard refuses a class without its probes on record; this only sees whether they are still to be made.
    const record = `${process.env.GPU_STOP_FILE}-probes`, key = [`galaxy-fit`, job, build, execFileSync('git', ['rev-parse', 'HEAD'], {encoding: 'utf8'}).trim()].join(' | ');
    const on = existsSync(record) ? (await readFile(record, 'utf8')).split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(x => x.key === key).map(x => x.scale) : [];
    const need = ![.25, .5].every(x => on.includes(x));
    if (need) {
      const {page, guard, take, set, camera} = await open(true), few = dearest(all);
      for (const scale of [.25, .5]) {
        await page.evaluate(() => globalThis.paced.costs(true));
        for (const d of few) { await set(d); await take(512 * scale, (d.scale ?? .198) / scale, 'scene'); if (all.some(x => x.engine)) await camera(256 * scale); }
        judge(await page.evaluate(() => globalThis.paced.costs(true)), scale, {state: guard, ...(software && {limit: 1e9})});
      }
      console.log('probed with', few.map(d => d.id).join(', '), JSON.stringify(await guard.finish()));
      await page.close();
    }
    const {page, guard, take, set, camera, ping} = await open(false);
    const pings = [await ping()];
    let done = 0;
    for (const d of todo) {
      if (done && Date.now() - start > limit) break; // one at least, or the probe was for nothing
      const t = Date.now(), px = d.scale ?? .198, planned = d.redshiftZ;
      await set(d);
      // The plan's distance knows nothing of dust and the shifted band: moved until the drawn light is that of the real galaxy.
      let first = null, now = null;
      for (let k = 0; d.aim && k < 4; k++) {
        const b64 = (await take(256, .396, 'scene')).b64;
        now = light(b64, 256);
        // As planned, before any move: its size and light are compared with the real galaxy's as well.
        if (!first) { first = now; await writeFile(join(dir, `${d.id}.planned.scene.f32`), doubled(b64)); }
        d.off = now.mag - d.target;
        if (!Number.isFinite(d.off)) throw Error(d.id + ' has no light');
        if (Math.abs(d.off) < .04 || k === 3) break;
        d.redshiftZ = Math.min(.3, Math.max(.003, d.redshiftZ * 10 ** (-d.off / 5)));
        await set(d);
      }
      const r = {scene: await take(512, px, 'scene')};
      if (d.engine) r.engine = await camera(256);
      const info = await page.evaluate(async () => ({obs: window.__galaxySession.state().obs, march: await window.__galaxySession.march(), work: {...globalThis.paced.stats}}));
      pings.push(await ping());
      const quick = pings.at(-1);
      // A picture without its galaxy, or with rays that never ended, is no picture.
      const bad = [info.march?.trouble, info.march?.walkCut && `${info.march.walkCut} rays cut`, info.march?.singleCut && `${info.march.singleCut} rays cut in one galaxy`].filter(Boolean).join('; ');
      if (bad) console.log(d.id, 'FAULT', bad);
      for (const k of ['scene', 'engine']) if (r[k]) await writeFile(join(dir, `${d.id}.${k}.f32`), Buffer.from(r[k].b64, 'base64'));
      await writeFile(join(dir, d.id + '.partial'), JSON.stringify({...d, plannedZ: planned, work: info.work, ping: quick, planned: first, moved: now, distanceMpc: info.obs.distanceMpc, bands: info.obs.bandIds, march: info.march, ...(bad && {fault: bad}), ms: Date.now() - t}));
      await rename(join(dir, d.id + '.partial'), join(dir, d.id + '.json'));
      done++;
      console.log(d.id, d.preset, Date.now() - t, 'ms;', info.work.sent, 'submissions, longest', info.work.longest.toFixed(0), 'ms,', info.work.over, 'over the limit;', info.work.marches, 'marches cut; ping', quick.middle.toFixed(1), 'to', quick.longest.toFixed(1), 'ms' + (d.aim ? `; moved ${(d.redshiftZ / planned).toFixed(2)} times in redshift, light off by ${d.off.toFixed(2)} mag, half-light radius ${first.rhalf.toFixed(1)} then ${now.rhalf.toFixed(1)} px` : ''));
    }
    console.log('ping before the first galaxy', JSON.stringify(pings[0]));
    console.log('sent', JSON.stringify(await guard.finish()), 'done', done, 'left', todo.length - done);
  } finally { await browser.close(); server.close(); }
}

await (args[0] === '--plan' ? plan(args.slice(1)) : draw(args));
