// GAMER calibration maps on the GPU, from the shader's own gamer_sum (dust-field.wgsl).
// usage: vite-node tools/gamer-cal-gpu.ts <configs.json> <outdir>
// Each config: { id, nu, nuSmall, fBreak, alpha, floor, top (kpc), shear, seed, mode: 'mw' | 'ss' }.
//
// The footprint filter G(z_r, sigma_u) = E[T(z_r + z_u)] is integrated numerically per
// config into a table (no LUT bake, no measured mean: the scorers divide by the map mean).
// MW: 256 x 256 px at 9 pc centred on the Sun, 4 x 4 sub-samples at a 2.25 pc footprint
//   (octaves down to ~33 pc period resolved at the solar stretch), 48 depth steps through
//   a sech^2 layer (H = 0.1 kpc, +-0.3 kpc). Matches noise-fit's Edenhofer measurement.
// SS: 8 patches of 256 x 256 px at 0.03 pc (7.7 pc) through a slab of the same depth
//   (2 x 2 sub-samples, 96 depth steps), centres scattered over 0.5 kpc around the Sun.
import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { defaultDustFieldParams, dustFieldUniform } from '../src/photometric/physics/dust/field';
import type { GamerParams } from '../src/photometric/physics/dust/gamer';

const FIELD = readFileSync(path.resolve(import.meta.dirname, '../src/shaders/photometric/dust-field.wgsl'), 'utf8');
const TZ = 512, TS = 64, ZT = 8;

const TABLE = `
struct Cal { a: vec4f, b: vec4f, c: vec4f }
@group(0) @binding(0) var<uniform> cal: Cal;
@group(0) @binding(1) var<storage, read_write> table: array<f32>;
var<private> alpha_b: f32;
fn T(z: f32) -> f32 { return pow(cal.a.y * cal.a.y + z * z, -0.5 * alpha_b); }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x; if (i >= ${4 * TZ * TS}u) { return; }
  let iz = i % ${TZ}u; let is = (i / ${TZ}u) % ${TS}u; let band = i / ${TZ * TS}u;
  alpha_b = cal.a.x * pow(cal.c.w, f32(band));
  let u = f32(iz) / ${TZ - 1}.0; let zr = ${ZT}.0 * u * u;
  let su = f32(is) / ${TS - 1}.0;
  if (su <= 0.0) { table[i] = T(zr); return; }
  let n = 4096; let h = 12.0 * su / f32(n);
  var s = 0.0; var w = 0.0;
  for (var k = 0; k <= n; k++) {
    let x = -6.0 * su + f32(k) * h; let g = exp(-0.5 * x * x / (su * su));
    s += g * T(zr + x); w += g;
  }
  table[i] = s / w;
}`;

const FNS = `
fn tab(zr: f32, su: f32) -> f32 { return tabb(0u, zr, su); }
fn tabb(band: u32, zr: f32, su: f32) -> f32 {
  let o = band * ${TZ * TS}u;
  let u = sqrt(min(abs(zr), ${ZT}.0) / ${ZT}.0) * ${TZ - 1}.0; let v = clamp(su, 0.0, 1.0) * ${TS - 1}.0;
  let i0 = min(u32(u), ${TZ - 2}u); let j0 = min(u32(v), ${TS - 2}u);
  let fu = u - f32(i0); let fv = v - f32(j0);
  let a = mix(table[o + j0 * ${TZ}u + i0], table[o + j0 * ${TZ}u + i0 + 1u], fu);
  let b = mix(table[o + (j0 + 1u) * ${TZ}u + i0], table[o + (j0 + 1u) * ${TZ}u + i0 + 1u], fu);
  return mix(a, b, fv);
}
// Cascade: four bands of four octaves, each one GAMER sum standardised by its own
// sigma and inverted (alpha_b = alpha d^b); bands are independent, so the filtered
// product is the product of filtered bands.
fn cascade(world: vec3f, footprint: f32) -> f32 {
  let frame = dust_frame(world); let scale = u_dust_field.scale;
  let q = frame.xyz / scale.x; let fp = max(footprint, 0.0) / scale.x;
  var phi = 1.0; var frequency = 1.0;
  for (var b = 0u; b < 4u; b++) {
    var sum = 0.0; var unres = 0.0; var tot = 0.0;
    for (var j = 0u; j < 4u; j++) {
      let k = 4u * b + j; let ak = u_dust_field.amp[b][j]; tot += ak * ak;
      let w = gamer_resolve(fp * max(frame.w, scale.w) * frequency);
      unres += (1.0 - w * w) * ak * ak;
      if (w > 0.0) { sum += w * ak * gamer_noise(vec3i(0), GAMER_ROT[k] * (q * frequency) + 17.0 * dust_octave_offset(f32(k)) + 31.0 * u_dust_field.phase.xyz); }
      frequency *= scale.y * GAMER_LAC[k];
    }
    let sig = sqrt(tot) * 0.27;
    phi *= tabb(b, sum / sig, min(1.0, sqrt(unres) * 0.27 / sig));
  }
  return phi;
}
`;

const MAP = `
struct Cal { a: vec4f, b: vec4f, c: vec4f }
@group(0) @binding(0) var<uniform> u_dust_field: DustFieldParams;
@group(0) @binding(1) var<uniform> cal: Cal;
@group(0) @binding(2) var<storage, read> table: array<f32>;
@group(0) @binding(3) var<storage, read_write> col: array<f32>;
fn dust_shear(r: f32, dr: f32) -> vec2f { return dust_log_spiral_shear(r); }
// Anchored at the galaxy centre: points are galaxy coordinates.
fn dust_anchor(i: u32) -> vec4f { return select(vec4f(0.0), vec4f(1.0, 0.0, 0.0, 15.0), i == 1u); }
fn dust_tile(uvw: vec3f, lod: f32) -> vec4f { return vec4f(0.0); }
${FNS}
// cal.a: (alpha, floor, pix, sub); cal.b: (x0, y0, zslice z, zweight); cal.c: (n, footprint, cascade, d)
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let n = u32(cal.c.x); if (gid.x >= n || gid.y >= n) { return; }
  let sub = u32(cal.a.w); let pix = cal.a.z;
  var s = 0.0;
  for (var sy = 0u; sy < sub; sy++) { for (var sx = 0u; sx < sub; sx++) {
    let x = cal.b.x + (f32(gid.x) - 0.5 * f32(n) + (f32(sx) + 0.5) / f32(sub)) * pix;
    let y = cal.b.y + (f32(gid.y) - 0.5 * f32(n) + (f32(sy) + 0.5) / f32(sub)) * pix;
    s += cascade(vec3f(x, y, cal.b.z), cal.c.y);
  } }
  col[gid.x + n * gid.y] += cal.b.w * s / f32(sub * sub);
}`;

// SUN: 600 x 400 px at 0.1 deg over l +-30, b +-20 from the Sun (R 8.2 kpc, z 20 pc), as SFD98
//   is sampled (6.1' beam). Smooth envelope exp(-(R - R0) / 2.6 kpc) sech^2(z / 0.1 kpc) with the
//   Local Bubble (r < 0.1 kpc) cut out; the field supplies the structure. Steps grow 1% with
//   distance to 6 kpc; each sample is filtered to max(pixel, half its step).
const SUN = `
struct Cal { a: vec4f, b: vec4f, c: vec4f }
@group(0) @binding(0) var<uniform> u_dust_field: DustFieldParams;
@group(0) @binding(1) var<uniform> cal: Cal;
@group(0) @binding(2) var<storage, read> table: array<f32>;
@group(0) @binding(3) var<storage, read_write> col: array<f32>;
fn dust_shear(r: f32, dr: f32) -> vec2f { return dust_log_spiral_shear(r); }
// Anchored at the galaxy centre: points are galaxy coordinates.
fn dust_anchor(i: u32) -> vec4f { return select(vec4f(0.0), vec4f(1.0, 0.0, 0.0, 15.0), i == 1u); }
fn dust_tile(uvw: vec3f, lod: f32) -> vec4f { return vec4f(0.0); }
${FNS}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= 600u || gid.y >= 400u) { return; }
  let l = radians(30.0 - 60.0 * (f32(gid.x) + 0.5) / 600.0);
  let b = radians(20.0 - 40.0 * (f32(gid.y) + 0.5) / 400.0);
  let sun = vec3f(8.2, 0.0, 0.02);
  let dir = vec3f(-cos(b) * cos(l), -cos(b) * sin(l), sin(b));
  let pix = radians(0.1);
  var s = 0.02 * pow(1.01, cal.b.x);
  var sum = 0.0;
  for (var i = cal.b.x; i < cal.b.y; i += 1.0) {
    let ds = 0.01 * s;
    let p = sun + (s + 0.5 * ds) * dir;
    let rr = length(p.xy);
    let env = exp(-(rr - 8.2) / 2.6) / pow(cosh(p.z / 0.1), 2.0) * smoothstep(0.08, 0.12, s);
    if (env > 1e-4) { sum += env * ds * cascade(p, max(s * pix, 0.5 * ds)); }
    s = s * 1.01;
  }
  col[gid.x + 600u * gid.y] += sum;
}`;

type Cfg = { id: string; d?: number; vertical?: number; nu: number; nuSmall?: number; fBreak?: number; alpha: number; floor: number; top: number; seed: number; mode: string; shear?: number };

const [cfgPath, out] = process.argv.slice(2);
const cfgs = JSON.parse(readFileSync(cfgPath!, 'utf8')) as Cfg[];
mkdirSync(out!, { recursive: true });
const RSUN = 8.2, H = 0.1;

function jobs(cfg: Cfg) {
  const p = defaultDustFieldParams(1);
  p.topPeriod = cfg.top;
  p.shear = cfg.shear ?? 0.646736577;
  p.vertical = cfg.vertical ?? 1 / Math.sqrt(0.846);
  p.phase = [0.137 + 0.37 * cfg.seed, 0.611 + 0.53 * cfg.seed, 0.293 + 0.71 * cfg.seed];
  const g: GamerParams = { nu: cfg.nu, nuSmall: cfg.nuSmall ?? cfg.nu, fBreak: cfg.fBreak ?? 1e9, alpha: cfg.alpha, floor: cfg.floor };
  const uniform = Array.from(dustFieldUniform(p, g));
  const maps: { file: string; x0: number; y0: number; pix: number; sub: number; slices: [number, number][]; sun?: boolean }[] = [];
  if (cfg.mode === 'sun') {
    // Step ranges (start, end) per dispatch: 600 log steps of 1% from 20 pc.
    maps.push({ file: `${cfg.id}.f32`, x0: 0, y0: 0, pix: 0, sub: 1, sun: true, slices: Array.from({ length: 10 }, (_, k) => [60 * k, 60 * (k + 1)] as [number, number]) });
  } else if (cfg.mode === 'mw') {
    const NZ = 48, Z = 0.3, sl: [number, number][] = [];
    let wsum = 0;
    for (let k = 0; k < NZ; k++) { const z = -Z + 2 * Z * (k + 0.5) / NZ; const w = 1 / Math.cosh(z / H) ** 2; sl.push([z, w]); wsum += w; }
    maps.push({ file: `${cfg.id}.f32`, x0: RSUN, y0: 0, pix: 0.009, sub: 4, slices: sl.map(([z, w]) => [z, w / wsum]) });
  } else {
    const PIX = 0.00003, N = 256, NZ = 96, Z = 0.5 * N * PIX;
    const sl: [number, number][] = Array.from({ length: NZ }, (_, k) => [-Z + 2 * Z * (k + 0.5) / NZ, 1 / NZ]);
    for (let q = 0; q < 8; q++) {
      const a = 2.399963 * q, r = 0.5 * Math.sqrt((q + 0.5) / 8);
      maps.push({ file: `${cfg.id}_p${q}.f32`, x0: RSUN + r * Math.cos(a), y0: r * Math.sin(a), pix: PIX, sub: 2, slices: sl.map(([z, w]) => [z + 0.01 * q, w]) });
    }
  }
  return { uniform, alpha: g.alpha, floor: g.floor, cascade: 1, d: cfg.d ?? 1, maps };
}

const server = http.createServer((_, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><title>cal</title>'); });
await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
const port = (server.address() as { port: number }).port;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
await page.goto(`http://127.0.0.1:${port}/`);
await page.evaluate(async ({ field, tableCode, mapCode, sunCode, tz, ts }) => {
  const adapter = await navigator.gpu.requestAdapter();
  const device = await adapter!.requestDevice();
  const mk = async (code: string) => {
    const module = device.createShaderModule({ code });
    const e = (await module.getCompilationInfo()).messages.filter(m => m.type === 'error');
    if (e.length) throw new Error(e.map(m => `${m.lineNum}: ${m.message}`).join('\n'));
    return device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: 'main' } });
  };
  const tablePipe = await mk(tableCode), mapPipe = await mk(field + mapCode), sunPipe = await mk(field + sunCode);
  const calBuf = device.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const fieldBuf = device.createBuffer({ size: 128, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const tableBuf = device.createBuffer({ size: 16 * tz * ts, usage: GPUBufferUsage.STORAGE });
  const colBuf = device.createBuffer({ size: 4 * 600 * 400, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
  const readBuf = device.createBuffer({ size: 4 * 600 * 400, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const tableBind = device.createBindGroup({ layout: tablePipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: calBuf } }, { binding: 1, resource: { buffer: tableBuf } }] });
  // One small cal buffer per slice so a whole map is one submission.
  const sliceBufs: GPUBuffer[] = [];
  (window as any).run = async (job: { uniform: number[]; alpha: number; floor: number; cascade: number; d: number; maps: { pix: number; sub: number; x0: number; y0: number; slices: [number, number][]; sun?: boolean }[] }) => {
    device.queue.writeBuffer(fieldBuf, 0, new Float32Array(job.uniform));
    device.queue.writeBuffer(calBuf, 0, new Float32Array([job.alpha, job.floor, 0, 0, 0, 0, 0, 0, 0, 0, 0, job.d]));
    let enc = device.createCommandEncoder();
    let pass = enc.beginComputePass(); pass.setPipeline(tablePipe); pass.setBindGroup(0, tableBind); pass.dispatchWorkgroups(Math.ceil(4 * tz * ts / 64)); pass.end();
    device.queue.submit([enc.finish()]);
    const outs: number[][] = [];
    for (const m of job.maps) {
      while (sliceBufs.length < m.slices.length) sliceBufs.push(device.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
      enc = device.createCommandEncoder();
      enc.clearBuffer(colBuf);
      m.slices.forEach(([z, w], k) => {
        const pipe = m.sun ? sunPipe : mapPipe;
        device.queue.writeBuffer(sliceBufs[k]!, 0, m.sun
          ? new Float32Array([job.alpha, job.floor, 0, 0, z, w, 0, 0, 0, 0, job.cascade, job.d])
          : new Float32Array([job.alpha, job.floor, m.pix, m.sub, m.x0, m.y0, z, w, 256, m.pix / m.sub, job.cascade, job.d]));
        const bind = device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [
          { binding: 0, resource: { buffer: fieldBuf } }, { binding: 1, resource: { buffer: sliceBufs[k]! } },
          { binding: 2, resource: { buffer: tableBuf } }, { binding: 3, resource: { buffer: colBuf } }] });
        pass = enc.beginComputePass(); pass.setPipeline(pipe); pass.setBindGroup(0, bind); if (m.sun) pass.dispatchWorkgroups(75, 50); else pass.dispatchWorkgroups(32, 32); pass.end();
      });
      enc.copyBufferToBuffer(colBuf, 0, readBuf, 0, 4 * 600 * 400);
      device.queue.submit([enc.finish()]);
      await readBuf.mapAsync(GPUMapMode.READ);
      outs.push(Array.from(new Float32Array(readBuf.getMappedRange().slice(0), 0, m.sun ? 600 * 400 : 256 * 256)));
      readBuf.unmap();
    }
    return outs;
  };
}, { field: FIELD, tableCode: TABLE, mapCode: MAP, sunCode: SUN, tz: TZ, ts: TS });

const t0 = Date.now();
let done = 0;
const budget = 1000 * Number(process.env.BUDGET ?? 1e9);
for (const cfg of cfgs) {
  if (Date.now() - t0 > budget) break;
  const j = jobs(cfg);
  if (j.maps.every(m => existsSync(`${out}/${m.file}`))) continue;
  const res: number[][] = await page.evaluate(job => (window as any).run(job), j);
  j.maps.forEach((m, k) => writeFileSync(`${out}/${m.file}`, Buffer.from(new Float32Array(res[k]!).buffer)));
  writeFileSync(`${out}/${cfg.id}.json`, JSON.stringify(cfg));
  if (++done % 20 === 0) console.log(`${done} configs, ${((Date.now() - t0) / done).toFixed(0)} ms each`);
}
console.log(`done ${done} in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
await browser.close();
server.close();
