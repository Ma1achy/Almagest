// Whether the trace of the spheres still draws the same numbers after its text was put together another way: node tools/body/equal.mjs OTHER_CHECKOUT [names]
// Both checkouts draw the same scenes (SOFT=1: in software; else on the chip, each page behind the guard of tools/gpu-safe: every scene at a quarter and at half of its size first, a stop ends it with 86), with one body of mist of every sort before the eye, and each pixel's light, share that passes, distance and what its water mirrors are held
// against each other. MIST=plain: in both, the walk through a body and the depth of all mist are short sums of everything they are given, so that both compile in reach; those two themselves are held by
// tests/unit/mist-walk.test.ts. Prints for each scene how many pixels differ and by how much at most. Ends with 1 where a pixel differs by more than --most (a share of the pixel's own light, 0.002 left out).
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { freePort } from '../free-port.mjs';
import { buildId, guardPage, judge, STOPPED } from '../gpu-safe/guard.mjs';
import { openBrowser } from '../soft-browser.mjs';

const args = process.argv.slice(2), at = args.indexOf('--most'), most = at < 0 ? 0.002 : Number(args.splice(at, 2)[1]);
const software = ['SOFT', 'SOFTWARE'].some(k => process.env[k] && process.env[k] !== '0');
const ladder = args[0] === '--ladder';
if (ladder && software) throw Error('Run the body ladder on a guarded chip with timestamp-query');
const roots = ladder ? [fileURLToPath(new URL('../..', import.meta.url))] : [resolve(args[0] ?? '.'), fileURLToPath(new URL('../..', import.meta.url))], only = args[1]?.split(',');
/** height: km over the ground or sea; sun: degrees of the first sun over the horizon there; pitch: degrees up from level, left out: at the ball's middle. mist: with one body of every sort. */
const SCENES = [
  ...ladder ? [{ name: 'specks', pose: 'far', specks: true }, { name: 'walk', pose: 'ground' }, { name: 'poles', pose: 'suns', poles: true }] : [],
  { name: 'two suns, globe', pose: 'globe', mist: true }, { name: 'two suns, near', pose: 'near', mist: true }, { name: 'two suns, warm', pose: 'near', um: [11, 8.5, 3.7] },
  { name: 'dry world, orbit', world: 'dry', height: 3000, sun: 40 }, { name: 'dry world, low', world: 'dry', height: 0.05, sun: 12, pitch: -4, mist: true },
  { name: 'wet world, orbit', world: 'wet', height: 9000, sun: 50 }, { name: 'wet world, high', world: 'wet', height: 6, sun: 25, pitch: -12, mist: true },
  { name: 'wet world, low sun', world: 'wet', height: 0.02, sun: 4, pitch: -3, mist: true }, { name: 'wet world, sea', world: 'wet', height: 0.004, sun: 30, pitch: -5, sea: true, mist: true },
  { name: 'wet world, under the sea', world: 'wet', height: -0.006, sun: 50, pitch: 20, sea: true }, { name: 'wet world, clouds', world: 'wet', height: 400, sun: 40, clouds: true },
  { name: 'giant', world: 'giant', height: 90000, sun: 40 },
].filter(s => !only || only.some(o => s.name.includes(o)));
const dir = mkdtempSync(join(tmpdir(), 'equal-')), browser = await openBrowser(chromium), got = [];
try {
  for (const [i, root] of roots.entries()) {
    const server = await createServer({ root, configFile: false, envFile: false, cacheDir: join(dir, String(i)), define: { __ALMAGEST_BUILD_SOURCE__: JSON.stringify({ mode: 'development' }) }, server: { host: '127.0.0.1', port: await freePort(), strictPort: true, hmr: false, watch: null, fs: { strict: false } }, logLevel: 'error' });
    await server.listen(); const all = [], build = buildId(join(root, 'src')); let page;
    // In software one page draws all; on the chip each scene has one of its own, for the guard goes by the scene.
    const open = async () => {
      page = await browser.newPage(); page.on('pageerror', e => console.log(root, e.message)); page.on('console', m => { if (m.type() === 'error') console.log(root, m.text().slice(0, 1500)); });
      await page.route('**/empty.html', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
    }, enter = async () => { await page.goto(server.resolvedUrls.local[0] + 'empty.html'); await page.evaluate(prepare, process.env.MIST === 'plain'); };
    if (software) { await open(); await enter(); }
    for (const s of SCENES) {
      s.ladder = ladder;
      const t = Date.now(); let one;
      if (software) one = await page.evaluate(draw, { s, scale: 1 }).catch(e => ({ failed: e.message.slice(0, 1500) }));
      else {
        await open();
        const guard = await guardPage(page, { lane: process.env.GPU_LANE || 'fast-compile', job: `${ladder ? 'ladder' : 'equal'} ${i ? 'new' : 'old'} ${s.name}${process.env.MIST === 'plain' ? ', plain mist' : ''}`, build, probing: true, march: false });
        try {
          await guard.race(enter());
          for (const scale of [0.25, 0.5]) { await guard.race(page.evaluate(() => globalThis.paced.costs(true))); await guard.race(page.evaluate(draw, { s, scale })); judge(await guard.race(page.evaluate(() => globalThis.paced.costs(true))), scale, { state: guard }); }
          one = await guard.race(page.evaluate(draw, { s, scale: 1 }));
        } catch (e) { if (guard.why) process.exit(STOPPED); one = { failed: e.message.slice(0, 1500) }; }
        await guard.finish(); await page.close();
      }
      if (ladder) {
        if (one.failed) throw Error(one.failed);
        for (const row of one.ladder) console.log(JSON.stringify({ scene: s.name, ...row }));
        continue;
      }
      all.push(one); console.log(`${i ? 'new' : 'old'} ${s.name}: ${one.failed ?? `${one.lit} lit pixels, parts ${one.parts || 'none'}, ${one.frames} frames`}, ${Math.round((Date.now() - t) / 1000)} s${one.compiled?.length ? `; compiled: ${one.compiled.join(', ')}` : ''}`);
    }
    if (software) await page.close();
    got.push(all); await server.close();
  }
} finally { await browser.close(); rmSync(dir, { recursive: true, force: true }); }

/** In the page, before anything is drawn: how long each trace takes to compile, and with `plain` the short sums in place of the mist. */
function prepare(plain) {
  const P = GPUDevice.prototype, later = P.createComputePipelineAsync, make = P.createShaderModule; globalThis.compiled = [];
  P.createComputePipelineAsync = async function (d) { const t = performance.now(), p = await later.call(this, d); if (/^body trace/.test(d.label ?? '')) globalThis.compiled.push(`${d.label} ${((performance.now() - t) / 1e3).toFixed(1)} s`); return p; };
  if (!plain) return;
  const body = (c, name, text) => { const m = new RegExp(`fn ${name}\\(`).exec(c); if (!m) return c; let i = c.indexOf('{', m.index), deep = 0; const from = i; do { if (c[i] === '{') deep++; else if (c[i] === '}') deep--; i++; } while (deep); return c.slice(0, from) + text + c.slice(i); };
  P.createShaderModule = function (d) {
    let c = body(d.code, 'mist_walk', '{ let l = sources[0].flux * (0.02 + 0.01 * own + 0.005 * abs(d) + 0.002 * dim.x + 0.001 * fract(m.seed * 0.37 + m.loss)) * exp(-length(eye) * 1e-3 / b.radius) * 1e-6; return MistHit(l * min(to - from_, 50.0), exp(-0.01 * min(to - from_, 90.0) * m.there), 0.0005 * (from_ + to)); }');
    c = body(c, 'mist_depth', '{ return 0.3 + 0.1 * fract(dot(p, vec3f(0.013, 0.017, 0.011))) + 0.05 * way.y + 0.01 * f32(steps); }');
    return make.call(this, { ...d, code: c });
  };
}
/** In the page: one scene, drawn until nothing of it is still being made; the numbers of every pixel. */
async function draw({ s, scale }) {
  const [{ BodyPass }, B, { makePage }, relief, { flightFrames }, { defaultCamera }, { MILKY_WAY_KPC_PER_UNIT: k }, P, L, { mistRows, mistsOf }, { finestLevel }, F] = await Promise.all(['/src/engine/body/pass.ts', '/src/engine/body/scene.ts', '/src/kinds/planet/land/page.ts', '/src/kinds/planet/land/relief.ts',
    '/src/universe/scene-frames.ts', '/src/core/camera.ts', '/src/makers/galaxy/milky-way.ts', '/tests/body/poses.ts', '/src/kinds/planet/living/example.ts', '/src/engine/surface/mist.ts', '/src/core/cube.ts', '/src/core/frames.ts'].map(x => import(x)));
  const w = (s.ladder ? 32 : 160) * scale, h = (s.ladder ? 32 : 104) * scale, a = await navigator.gpu.requestAdapter(), dev = globalThis.dev ??= await a.requestDevice({ requiredFeatures: [...a.features].filter(f => /float32-filterable|rg11b10|bgra8|timestamp-query/.test(f)), requiredLimits: Object.fromEntries(['maxStorageTexturesPerShaderStage', 'maxStorageBuffersPerShaderStage'].map(n => [n, a.limits[n]])) });
  const errors = globalThis.faults ??= []; if (!globalThis.heard) { globalThis.heard = true; dev.addEventListener('uncapturederror', e => { if (errors.length < 5) errors.push(e.error.message); }); }
  const pass = new BodyPass(dev), lands = new Map(); pass.landLayers = 2;
  pass.makePage = q => { const n = JSON.stringify([q.land, q.radiusM]); if (!lands.has(n)) lands.set(n, relief.world(q.land, q.radiusM)); return makePage(lands.get(n), q.face, q.level, q.i, q.j); };
  const sized = { width: w, height: h, focalLength_mm: undefined }; let scene, camera;
  if (s.pose) { scene = B.twoSuns(); camera = Object.assign(defaultCamera(w, h), P.poses(scene, k)[s.pose], sized); }
  else {
    scene = L.livingScene(s.world, s.clouds ? {} : { clouds: 'off' });
    const ball = scene.spheres.find(x => x.id === 'world'), R = ball.radiusM, add = (a, x, t = 1) => a.map((v, i) => v + t * x[i]), dot = (a, x) => a.reduce((q, v, i) => q + v * x[i], 0), sun = P.unit(add(scene.spheres[0].position, ball.position, -1)), pole = ball.spin.pole, solid = B.systemFrames(scene).solid.find(x => x.frame.id.endsWith('/world')), rad = Math.PI / 180;
    const north = P.unit(add(pole, sun, -dot(pole, sun))), side = P.unit(P.cross(north, sun)), upAt = e => { const z = (90 - s.sun) * rad; return P.unit(add(add(sun.map(x => x * Math.cos(z)), side, Math.sin(z) * Math.cos(e)), north, Math.sin(z) * Math.sin(e))); };
    const high = up => ball.land ? relief.groundHeight(relief.world(ball.land, R), finestLevel(R) - 8)(P.unit([...F.convertVector(up, scene.frame, solid.ground)])) : 0;
    // Round the sun until the ground there is what is asked: open sea, or land.
    let up = upAt(0.3); if (s.height < 60) for (let e = 0; e < 6.28; e += 0.05) { const z = high(upAt(e)); if (s.sea ? z < -40 : z > 5 && z < 2500) { up = upAt(e); break; } }
    const eye = add(ball.position, up, R + (s.height < 60 ? Math.max(high(up), 0) : 0) + s.height * 1e3); let look = up.map(x => -x), top = Math.abs(dot(up, pole)) > 0.95 ? side : pole;
    if (s.pitch !== undefined) { const to = P.unit(add(sun, up, -dot(sun, up))), left = P.unit(P.cross(up, to)), way = add(to.map(x => x * Math.cos(0.6)), left, Math.sin(0.6)); look = add(way.map(x => x * Math.cos(s.pitch * rad)), up, Math.sin(s.pitch * rad)); top = up; }
    camera = Object.assign(defaultCamera(w, h), P.place(scene, k, eye, look, top, 60), sized);
  }
  if (s.poles) {
    const star = scene.spheres.find(x => x.id === 'sun b');
    star.star = { seed: 7, gravity: 24, day: 86400, axes: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
    const eye = [...star.position];
    eye[2] += 4 * star.radiusM;
    camera = Object.assign(defaultCamera(w, h), P.place(scene, k, eye, [0, 0, -1], [0, 1, 0], 40), sized);
  }
  if (s.specks) camera = Object.assign(defaultCamera(w, h), P.place(scene, k, [0, 0, 1e16], [0, 0, -1], [0, 1, 0], 60), sized);
  // Every sort of mist, side by side before the eye, 60 m off and more; those a place's state makes and an old place's cloud are laid by hand behind the listed ones.
  let rows = null;
  if (s.mist) {
    const thing = (mist, at) => ({ at, axes: [[1, 0, 0], [0, 0, 1], [0, -1, 0]], entry: { key: mist.is, kind: { mist: () => [mist] }, item: { data: null } } });
    rows = mistRows(mistsOf([
      thing({ is: 'fall', at: [0, 0, 0], out: [0, -1, 0], half: 6, high: 40, flow: 0.6, speed: 2, pull: 9.81, wind: [0.4, 0.2], seed: 3 }, [-60, 20, -90]), thing({ is: 'puff', at: [0, 0, 0], half: [14, 10, 8], loss: 0.12, lumps: 9, seed: 5 }, [-25, 5, -80]),
      thing({ is: 'layer', at: [0, 0, 0], half: [30, 30, 6], loss: 0.04, lumps: 12, seed: 2 }, [10, -14, -90]), thing({ is: 'even', at: [0, 0, 0], half: [9, 9, 9], loss: 0.05, g: 0.6 }, [22, 8, -70]), thing({ is: 'low', at: [0, 0, 0], half: [400, 400, 30], loss: 0.002, falls: 5 }, [0, -10, -200]),
      thing({ is: 'drop', at: [0, 0, 0], out: [0, -1, 0], half: 5, high: 14, flow: 0.8, speed: 2, pull: 9.81, lip: [0, 0, 3], nth: 0, one: true, noise: 7 }, [38, 8, -60]), thing({ is: 'deck', at: [0, 0, 0], half: [500, 500, 40], loss: 0.01, lumps: 90, seed: 4, cover: 0.6, radiusM: 6e6 }, [0, 90, -400]),
    ]), () => 1, 100);
    [1, 2, 3, 4, 5, 6, 7, 9, 10].forEach((law, j) => { const n = rows[0]++, x = -56 + 14 * j; rows.set([x, -12, -75, 8, 6, 6, 6, law === 5 ? 0.01 : 0.3, 1, 0, 0, law === 4 ? 12 : 2, 0, 0, -1, law, 0, 1, 0, 14, 0, 0, 0, 1], 4 + 24 * n); });
  }
  const frames = flightFrames(k, B.systemFrames(scene)), bands = { channels: (s.um ?? [0.62, 0.55, 0.46]).map(x => [[x, 1]]), z: 0 };
  await pass.prepare(scene); pass.scene = scene; pass.size(w, h);
  let n = 0, still = 0; const end = performance.now() + 9e5;
  while (still < 5 && performance.now() < end) {
    pass.write(camera, frames, 1e9, 1, bands, Infinity); if (pass.life && !pass.life.mirrors) { pass.life.mirrors = true; continue; } pass.mist(rows);
    const e = dev.createCommandEncoder(); pass.encode(e); dev.queue.submit([e.finish()]); await dev.queue.onSubmittedWorkDone(); n++;
    const waits = pass.partsWaited || pass.life && globalThis.__livingReady === false || globalThis.__landReady === false; still = waits ? 0 : still + 1; if (waits) await new Promise(r => setTimeout(r, 50));
  }
  if (s.ladder) {
    if (still < 5) throw Error('The scene has not settled for the ladder');
    const { timeLadder } = await import('/tools/perf/body-ladder.ts');
    const ladder = await timeLadder(pass);
    pass.destroy();
    if (errors.length) throw Error(errors.splice(0).join('\n'));
    return { ladder };
  }
  const water = pass.life?.mirror ?? dev.createTexture({ size: [1, 1], format: 'rgba32uint', usage: 4 }), { default: packed } = await import('/src/engine/volume/shaders/packed-light.wgsl?raw');
  const code = `${packed}\n@group(0) @binding(0) var a: texture_2d<u32>; @group(0) @binding(1) var t: texture_2d<f32>; @group(0) @binding(2) var d: texture_2d<f32>; @group(0) @binding(4) var m: texture_2d<u32>; @group(0) @binding(3) var<storage, read_write> o: array<vec4f>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) i: vec3u) { if (any(i.xy >= vec2u(${w}u, ${h}u))) { return; } let q = 3u * (i.y * ${w}u + i.x); let y = textureLoad(m, i.xy % textureDimensions(m), 0);
  o[q] = vec4f(unpack_light(textureLoad(a, i.xy, 0).x), textureLoad(d, i.xy, 0).x); o[q + 1u] = textureLoad(t, i.xy, 0); o[q + 2u] = vec4f(unpack_light(y.y) + unpack_light(y.z), f32(y.x >> 24u)); }`;
  const pipe = dev.createComputePipeline({ layout: 'auto', compute: { entryPoint: 'main', module: dev.createShaderModule({ code }) } }), size = w * h * 48, out = dev.createBuffer({ size, usage: 132 }), back = dev.createBuffer({ size, usage: 9 }), q = dev.createCommandEncoder(), p = q.beginComputePass();
  p.setPipeline(pipe); p.setBindGroup(0, dev.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [...[pass.light, pass.through, pass.dist].map((t, binding) => ({ binding, resource: t.createView() })), { binding: 3, resource: { buffer: out } }, { binding: 4, resource: water.createView() }] }));
  p.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8)); p.end(); q.copyBufferToBuffer(out, 0, back, 0, size); dev.queue.submit([q.finish()]); await back.mapAsync(1);
  const all = [...new Float32Array(back.getMappedRange())], parts = pass.parts; pass.destroy(); if (errors.length) throw new Error(errors.splice(0).join('\n'));
  return { all, parts, frames: n, ready: still >= 5, lit: all.filter((x, i) => i % 12 === 1 && x > 0).length, compiled: globalThis.compiled.splice(0) };
}

if (ladder) process.exit(0);

// These were in every trace before they were optional parts.
const known = parts => parts?.replace(/\+?\b(mist|gas|tilted|ringforms)\b/g, '');
let bad = 0;
SCENES.forEach((s, i) => {
  const [a, b] = [got[0][i], got[1][i]]; if (a.failed || b.failed || !a.ready || !b.ready || known(a.parts) !== known(b.parts) || !a.lit) { bad++; console.log(`FAIL ${s.name}: ${a.failed ?? b.failed ?? (known(a.parts) !== known(b.parts) ? `parts ${a.parts} and ${b.parts}` : a.lit ? 'not all of it was made in time' : 'nothing is lit')}`); return; }
  let other = 0, worst = 0, far = 0, share = 0, mirror = 0; const mean = a.all.reduce((q, x, j) => q + (j % 12 === 1 ? x : 0), 0) / (a.all.length / 12);
  for (let p = 0; p < a.all.length; p += 12) {
    const x = a.all.slice(p, p + 12), y = b.all.slice(p, p + 12); if (x.some((v, j) => !Object.is(v, y[j]))) other++;
    for (let c = 0; c < 3; c++) { worst = Math.max(worst, Math.abs(x[c] - y[c]) / Math.max(x[c], 0.01 * mean, 1e-30)); mirror = Math.max(mirror, Math.abs(x[8 + c] - y[8 + c]) / Math.max(x[8 + c], 0.01 * mean, 1e-30)); }
    far = Math.max(far, Math.abs(x[3] - y[3]) / Math.max(x[3], 1e-9)); for (let c = 4; c < 8; c++) share = Math.max(share, Math.abs(x[c] - y[c]));
  }
  const off = Math.max(worst, far, share, mirror) > most; if (off) bad++;
  console.log(`${off ? 'FAIL' : 'ok  '} ${s.name}: ${other} of ${a.all.length / 12} pixels differ; at most: light ${worst.toExponential(1)}, distance ${far.toExponential(1)}, share ${share.toExponential(1)}, water ${mirror.toExponential(1)}`);
});
process.exit(bad ? 1 : 0);
