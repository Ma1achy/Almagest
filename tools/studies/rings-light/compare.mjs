// Draws the ring of a seeded world with the old ring pass (read from the commit the port started from) and with the compose shader, from the same
// tables, on a software adapter, and counts what the two shadows take from the whole light picture. node tools/studies/rings-light/compare.mjs [picture.ppm]
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { softBrowser } from '../../cli/browser/soft-browser.mjs';

const OLD = '1968df2b:src/kinds/cosmos/ring/pass.wgsl', SIZE = 128;
const root = resolve(import.meta.dirname, '../../..'), dir = mkdtempSync(join(tmpdir(), 'ring-compare-'));
const server = await createServer({ root, envFile: false, logLevel: 'error', cacheDir: join(dir, 'vite'), server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });

function oldFunctions() {
  const text = execFileSync('git', ['show', OLD], { cwd: root, encoding: 'utf8' }), kept = text.slice(text.indexOf('struct Ring {'), text.indexOf('fn rings_shade'));
  const moons = kept.indexOf('fn ring_moons'), shone = kept.indexOf('fn ring_shone');
  return (kept.slice(0, moons) + kept.slice(shone))
    .replace(/@group\(0\) @binding\(17\)[^\n]*\n/, '').replace(/fn ring_texel[^\n]*\n/, 'fn ring_texel(i: u32) -> vec4f { return T[i]; }\n');
}

const probe = `
@group(0) @binding(8) var<storage, read_write> probed: array<vec4f>;
@compute @workgroup_size(8, 8) fn probe(@builtin(global_invocation_id) g: vec3u) {
  let n = compose_cfg.width;
  if (g.x >= n || g.y >= n) { return; }
  let dir = normalize(vec3f(f32(g.x) + 0.5 - 0.5 * f32(n), f32(g.y) + 0.5 - 0.5 * f32(n), compose_cfg.focalPx));
  let off = compose_cfg.firstTile;
  let seen = ring_seen(off, dir, compose_cfg.focalPx);
  probed[g.y * n + g.x] = select(vec4f(0.0, 0.0, 0.0, -1.0), vec4f(seen.radiance, seen.passes), seen.distanceM >= 0.0);
}`;

const oldShader = () => `
struct RingForm { shift: f32, deep: f32, high: f32, dust: f32 }
struct RingAt { r: f32, a: f32, phi: f32, b: f32 }
const RING_KM = 1.0;
fn ring_form(at: RingAt, w: f32) -> RingForm { return RingForm(0.0, 0.0, 0.0, 0.0); }
fn ring_relief(r: f32, phi: f32, w: f32, s: vec3f, high: f32) -> f32 { return 1.0; }
fn form_tall(r: f32) -> bool { return false; }
@group(0) @binding(0) var<storage, read> T: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> probed: array<vec4f>;
struct Ask { off: u32, n: u32, focal: f32 }
@group(0) @binding(2) var<uniform> ask: Ask;
${oldFunctions()}
@compute @workgroup_size(8, 8) fn probe(@builtin(global_invocation_id) g: vec3u) {
  let n = ask.n;
  if (g.x >= n || g.y >= n) { return; }
  let off = ask.off;
  let dir = normalize(vec3f(f32(g.x) + 0.5 - 0.5 * f32(n), f32(g.y) + 0.5 - 0.5 * f32(n), ask.focal));
  probed[g.y * n + g.x] = vec4f(0.0, 0.0, 0.0, -1.0);
  let head = T[off]; let pole = T[off + 1u].xyz; let ex = T[off + 3u].xyz; let ey = T[off + 4u].xyz; let sun = T[off + 5u].xyz;
  var R: Ring;
  R.r0 = T[off + 1u].w; R.wide = T[off + 2u].x; R.across = bitcast<u32>(T[off + 2u].y); R.haze = T[off + 2u].w;
  R.law = vec4f(T[off + 8u].xyz, T[off + 2u].z);
  R.dust = T[off + 7u].xyz; R.means = bitcast<u32>(T[off + 6u].w); R.edge = bitcast<u32>(T[off + 7u].w);
  R.gap = 4u * R.across;
  R.looks[0] = bitcast<vec4u>(T[off + 9u]);
  let down = dot(dir, pole);
  let t = dot(head.xyz, pole) / down;
  if (abs(down) < 1e-9 || !(t > 0.0)) { return; }
  let at = (dir * t - head.xyz) / head.w;
  let q = vec2f(dot(at, ex), dot(at, ey));
  let v = vec3f(dot(-dir, ex), dot(-dir, ey), dot(-dir, pole));
  let s = vec3f(dot(sun, ex), dot(sun, ey), dot(sun, pole));
  let r = length(q);
  let mu = clamp(abs(v.z), RING_LOW, 1.0);
  let ra = dot(q, v.xy) / max(r * length(v.xy), 1e-9);
  let w = t / (ask.focal * head.w) * sqrt(max(sq(ra / mu) + 1.0 - ra * ra, 0.0));
  if (r + w < R.r0 || r - w > R.r0 + R.wide) { return; }
  if (!(ring_span(R, r, w).z > 0.0)) { return; }
  let seen = ring_light(R, 0u, q.x, q.y, v, s, w, RingForm(0.0, 0.0, 0.0, 0.0));
  let lit = seen.light * ring_eclipse(R, vec3f(q, 0.0), s, T[off + 3u].w) * T[off + 6u].xyz / 3.14159265359;
  probed[g.y * n + g.x] = vec4f(lit, seen.pass_on);
}`;

let browser, bad = 0;
try {
  const load = path => server.ssrLoadModule(path);
  const { visit } = await load('/tests/unit/kinds/cosmos/ring/ringed.ts');
  const { packLightScene, composeUniformWords, PRIM_KIND } = await load('/src/engine/render/picture/pack.ts');
  const { composeCode } = await load('/src/engine/render/picture/shader-code.ts');
  const view = await visit(SIZE, 7, .35), { light, view: flat } = await view.settle();
  const packed = packLightScene(light, flat, 1 << 27);
  if (!packed.ok) throw Error(JSON.stringify(packed.error));
  const p = packed.value;
  // No moon stands near this ring, so one is set sunward of it to hold its eclipse.
  const ring = light.rings[0], { ringAxes } = await load('/src/engine/render/picture/ring.ts');
  const [ex] = ringAxes(ring.pole);
  const both = [1, -1].map(side => ({ centre: ex.map((x, i) => 1.7 * side * x + .4 * ring.sunDir[i]), radius: .25 }));
  light.rings[0] = { ...ring, sheet: { ...ring.sheet, moons: both } };
  const mooned = packLightScene(light, flat, 1 << 27).value;
  light.rings[0] = ring;
  light.points.forEach(point => { delete point.ringShade; });
  const bare = packLightScene(light, flat, 1 << 27).value;
  const offsets = [];
  for (let t = 0; t < p.tileCount; t++) for (let i = 0; i < p.tileData[4 * t + 2]; i++) {
    const entry = p.tileData[p.tileData[4 * t + 1] + i];
    if (entry >>> 28 === PRIM_KIND.ring) offsets.push(entry & 0x0fffffff);
  }
  const off = offsets[0];
  if (off === undefined) throw Error('No ring in the packed picture');
  browser = await softBrowser(chromium);
  const page = await browser.newPage(), url = 'http://localhost/rings';
  await page.route(url, r => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto(url);
  const b64 = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
  const askWords = new Uint32Array(4); askWords[0] = off; askWords[1] = SIZE; new Float32Array(askWords.buffer)[2] = p.focalPx;
  const out = await page.evaluate(async input => {
    const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
    const adapter = await navigator.gpu.requestAdapter(), device = await adapter.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize, maxStorageBuffersPerShaderStage: 8 } });
    const buffer = (data, usage) => { const b = device.createBuffer({ size: Math.ceil(data.byteLength / 16) * 16, usage, mappedAtCreation: true }); new Uint8Array(b.getMappedRange()).set(data); b.unmap(); return b; };
    const store = s => buffer(bytes(s), GPUBufferUsage.STORAGE), uniform = s => buffer(bytes(s), GPUBufferUsage.UNIFORM);
    const written = size => device.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    const run = async (code, entry, entries, result, x, y) => {
      device.pushErrorScope('validation');
      const module = device.createShaderModule({ code });
      const pipeline = device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: entry } });
      const group = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: entries.map(([binding, b]) => ({ binding, resource: { buffer: b } })) });
      const read = device.createBuffer({ size: result.size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      const encoder = device.createCommandEncoder(), pass = encoder.beginComputePass();
      pass.setPipeline(pipeline); pass.setBindGroup(0, group); pass.dispatchWorkgroups(x, y); pass.end();
      encoder.copyBufferToBuffer(result, 0, read, 0, result.size); device.queue.submit([encoder.finish()]);
      const said = await device.popErrorScope();
      if (said) throw Error(said.message + (await module.getCompilationInfo()).messages.map(m => ` | ${m.lineNum}: ${m.message}`).join(''));
      await read.mapAsync(GPUMapMode.READ);
      return new Uint8Array(read.getMappedRange()).slice();
    };
    const n = input.size, groups = Math.ceil(n / 8), prims = store(input.primitives);
    const was = written(n * n * 16), a = await run(input.old, 'probe', [[0, prims], [1, was], [2, uniform(input.ask)]], was, groups, groups);
    const now = written(n * n * 16), b = await run(input.compose + input.probe, 'probe', [[0, uniform(input.probeCfg)], [3, prims], [8, now]], now, groups, groups);
    const radiance = written(n * n * 48);
    const c = await run(input.compose, 'composeTile', [[0, uniform(input.cfg)], [1, store(input.views)], [2, store(input.tileData)], [3, prims],
      [4, store(input.cloudLayers)], [5, store(input.cloudDensity)], [6, store(input.surfaceHits)], [7, radiance]], radiance, input.tileGroups, input.tilePx / 8);
    const text = u => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
    const unshaded = written(n * n * 48);
    const d = await run(input.compose, 'composeTile', [[0, uniform(input.cfg)], [1, store(input.views)], [2, store(input.tileData)], [3, store(input.bare)],
      [4, store(input.cloudLayers)], [5, store(input.cloudDensity)], [6, store(input.surfaceHits)], [7, unshaded]], unshaded, input.tileGroups, input.tilePx / 8);
    const eclipsed = written(n * n * 16);
    const e = await run(input.compose + input.probe, 'probe', [[0, uniform(input.probeCfg)], [3, store(input.mooned)], [8, eclipsed]], eclipsed, groups, groups);
    return { was: text(a), now: text(b), picture: text(c), unshaded: text(d), eclipsed: text(e) };
  }, { size: SIZE, old: oldShader(), compose: composeCode(), probe, primitives: b64(p.primitives), bare: b64(bare.primitives), mooned: b64(mooned.primitives), ask: b64(askWords), probeCfg: b64(composeUniformWords(p, off, p.tileCount)),
    cfg: b64(composeUniformWords(p, 0, p.tileCount)), views: b64(p.views), tileData: b64(p.tileData), cloudLayers: b64(p.cloudLayers), cloudDensity: b64(p.cloudDensity), surfaceHits: b64(p.surfaceHits),
    tileGroups: Math.ceil(p.tileCount * p.tilePx / 8), tilePx: p.tilePx });
  const floats = s => { const b = Buffer.from(s, 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
  const was = floats(out.was), now = floats(out.now), picture = floats(out.picture);
  // Differences of light as a share of the brightest pixel; differences of what passes as they are.
  const report = (name, pixels, one, other) => {
    let top = 0; for (let i = 0; i < pixels; i++) for (const v of one(i).slice(0, 3)) top = Math.max(top, v);
    let worst = 0, sum = 0, passes = 0, hits = 0, unlike = 0;
    for (let i = 0; i < pixels; i++) {
      const x = one(i), y = other(i);
      if ((x[3] < 0) !== (y[3] < 0)) { unlike++; continue; }
      if (x[3] < 0) continue;
      hits++;
      for (let c = 0; c < 3; c++) { const d = Math.abs(x[c] - y[c]) / top; worst = Math.max(worst, d); sum += d / 3; }
      passes = Math.max(passes, Math.abs(x[3] - y[3]));
    }
    console.log(`${name}: ${hits} pixels, light differs by at most ${worst.toExponential(2)} and on average ${(sum / hits).toExponential(2)} of the brightest, share passed by at most ${passes.toExponential(2)}, ${unlike} pixels met by one alone`);
    return { worst, passes, unlike, hits };
  };
  const at = a => i => a.subarray(4 * i, 4 * i + 4);
  const old = report('old ring pass against compose', SIZE * SIZE, at(was), at(now));
  const unshaded = floats(out.unshaded);
  let shaded = 0, deepest = 1;
  for (let i = 0; i < SIZE * SIZE; i++) {
    const with_ = picture[12 * i], without = unshaded[12 * i];
    if (without > 0 && with_ < .98 * without) { shaded++; deepest = Math.min(deepest, with_ / without); }
  }
  console.log(`ring shadow on the planet: ${shaded} pixels darker, the darkest keeps ${deepest.toFixed(3)} of its light`);
  if (!(old.hits > 500 && old.worst < 2e-2 && old.passes < 1e-3)) bad++;
  const eclipsed = floats(out.eclipsed);
  let under = 0, lit = 0;
  for (let i = 0; i < SIZE * SIZE; i++) if (now[4 * i] > 0) { lit++; if (eclipsed[4 * i] < .9 * now[4 * i]) under++; }
  console.log(`two moons' shadows on the ring: ${under} of its ${lit} lit pixels darker by a tenth or more`);
  if (!shaded || !under) bad++;
  const file = process.argv[2];
  if (file) {
    const lit = [...picture].filter((v, i) => i % 12 < 3 && v > 0).sort((a, b) => a - b), top = lit[Math.floor(.99 * (lit.length - 1))];
    const bytes = Buffer.alloc(SIZE * SIZE * 3);
    for (let i = 0; i < SIZE * SIZE; i++) for (let c = 0; c < 3; c++) bytes[3 * i + c] = Math.round(255 * Math.min(1, picture[12 * i + c] / top) ** (1 / 2.2));
    writeFileSync(file, Buffer.concat([Buffer.from(`P6\n${SIZE} ${SIZE}\n255\n`), bytes]));
  }
} finally { await browser?.close(); await server.close(); rmSync(dir, { recursive: true, force: true }); }
process.exit(bad ? 1 : 0);
