// The sparse march's own passes over a scene that is known in closed form: a sheet of dust before a sheet of light, and small bright knots (check.mjs).
import { BLOCK, historyPipes, MarchHistory, sparseJitter, unitRows, type MarchView } from '../../src/photometric/volume/march-history';

type Pose = { x: number; z: number; yaw: number };
export interface Options { w: number; h: number; one: number; spare: number; most: number; pictures: number; sideways: number; forward: number; turn: number; code: { allot: string; history: string }; keep: number[] }
const DUST = 1, LIGHT = 3;
const wave = (x: number, y: number, s: number) => .5 + .5 * Math.sin(x * s + 1.3 * Math.sin(y * s * .7)) * Math.cos(y * s * 1.1 + .8 * Math.sin(x * s * .6));
/** Optical depth and light of the ray through pixel (px, py), and the depths of both. */
function ray(obs: Float32Array, at: Pose, px: number, py: number) {
  const sx = (px - obs[3]!) / obs[49]!, sy = (py - obs[7]!) / obs[49]!, d = [12, 16, 20].map(i => obs[i]! * sx + obs[i + 1]! * sy - obs[i + 2]!);
  const eye = [at.x, 0, at.z], hit = (z: number) => { const t = (z - eye[2]!) / d[2]!; return [t, eye[0]! + t * d[0]!, eye[1]! + t * d[1]!] as const; };
  const a = hit(-DUST), b = hit(-LIGHT), tau = 1.6 * wave(a[1], a[2], 40) ** 6 + .1;
  let light = .25 + .5 * wave(b[1] + 9, b[2], 9);
  // Knots from about a texel wide to several.
  for (let k = 0; k < 14; k++) { const x = (k - 6.5) * .33, y = .55 * Math.sin(k * 2.4), s = .0025 * (1 + k % 5); light += 14 * Math.exp(-((b[1] - x) ** 2 + (b[2] - y) ** 2) / (2 * s * s)); }
  return { tau, light: light * Math.exp(-tau), dust: a[0], far: b[0] };
}
export async function run(o: Options) {
  const adapter = await navigator.gpu.requestAdapter(), dev = await adapter!.requestDevice(), errors: string[] = [];
  dev.addEventListener('uncapturederror', e => errors.push((e as GPUUncapturedErrorEvent).error.message));
  const { w, h } = o, T = GPUTextureUsage, plane = () => dev.createTexture({ size: [w, h], format: 'rgba32float', usage: T.TEXTURE_BINDING | T.STORAGE_BINDING | T.COPY_SRC | T.COPY_DST });
  const rays = [plane(), plane(), plane(), plane()], shown = [plane(), plane(), plane()], tiles = 4096, work = dev.createBuffer({ size: 64 + 4 * 779 * tiles, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const kept = new MarchHistory(dev, await historyPipes(dev, o.code), w, h), across = Math.ceil(w / 16), rows = unitRows(w, h, { one: o.one, spare: o.spare, most: o.most }, tiles);
  const view = (at: Pose): MarchView => {
    const obs = new Float32Array(80), c = Math.cos(at.yaw), s = Math.sin(at.yaw);
    // Camera to world, by rows.
    obs.set([c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0], 12); obs[3] = w; obs[7] = h; obs[49] = 1.6 * w; obs[29] = 1;
    return { obs, origin: [at.x, 0, at.z] };
  };
  const put = (t: GPUTexture, data: Float32Array<ArrayBuffer>) => dev.queue.writeTexture({ texture: t }, data, { bytesPerRow: 16 * w }, [w, h]);
  const read = async (t: GPUTexture) => {
    const row = Math.ceil(16 * w / 256) * 256, b = dev.createBuffer({ size: row * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = dev.createCommandEncoder();
    e.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: row }, [w, h]); dev.queue.submit([e.finish()]); await b.mapAsync(GPUMapMode.READ);
    const all = new Float32Array(b.getMappedRange()), out = new Float32Array(4 * w * h);
    for (let y = 0; y < h; y++) out.set(all.subarray(y * row / 4, y * row / 4 + 4 * w), 4 * w * y);
    b.destroy(); return out;
  };
  const words = async (from: number, n: number) => { const b = dev.createBuffer({ size: 4 * n, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = dev.createCommandEncoder(); e.copyBufferToBuffer(work, 64 + 4 * from, b, 0, 4 * n); dev.queue.submit([e.finish()]); await b.mapAsync(GPUMapMode.READ); return new Uint32Array(b.getMappedRange().slice(0)); };
  const cell = (seed: number, x: number, y: number) => { let n = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(seed + 1, 1274126177); n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 2 ** 32; };
  const sample = (v: MarchView, at: Pose, x: number, y: number, j: readonly number[]) => ray(v.obs, at, 2 * (x + (j[1]! + cell(1, x, y)) % 1), 2 * (y + (j[2]! + cell(2, x, y)) % 1));
  const write = (p: Float32Array[], i: number, r: ReturnType<typeof ray>) => { p[0]!.fill(r.dust, i, i + 4); p[1]!.fill(r.dust, i, i + 4); p[2]!.set([r.tau, r.light, r.light, r.light], i); p[3]!.set([r.far, .05, r.light, 0], i); };
  const out: { n: number; rays: number; whole: number; light: number[]; truth: number[]; truthTau: number[]; tent: number[] }[] = [];
  let was: MarchView | null = null, at: Pose = { x: 0, z: 0, yaw: 0 };
  for (let n = 0; n < o.pictures; n++) {
    if (n) at = { x: at.x + o.sideways, z: at.z - o.forward, yaw: at.yaw + o.turn };
    const now = view(at), p = [0, 1, 2, 3].map(() => new Float32Array(4 * w * h));
    let marched = 0, whole = 0;
    if (!was) {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) write(p, 4 * (y * w + x), sample(now, at, x, y, [0, .5, .5]));
      p.slice(0, 3).forEach((d, i) => put(shown[i]!, d)); marched = w * h;
    } else {
      const j = kept.jitter; let e = dev.createCommandEncoder();
      kept.keep(e, shown); kept.allot(e, work, tiles, rows, o.one); dev.queue.submit([e.finish()]);
      const units = await words(778 * tiles, rows * across);
      // Texels no ray went through hold what no picture may show.
      p.forEach(d => d.fill(1e6));
      for (const r of units) {
        if (r === 0xffffffff) continue;
        const cx = (r & 1023) * BLOCK[0], cy = (r >>> 10 & 4095) * BLOCK[1], sub = r >>> 22 & 7, all = (r >>> 25 & 1) === 1; whole += +all;
        for (let ly = 0; ly < 2; ly++) for (let lx = 0; lx < 16; lx++) {
          const x = all ? cx + (sub & 1) * 16 + lx : cx + 2 * lx + (sub & 1), y = all ? cy + (sub >> 1) * 2 + ly : cy + 4 * ly + (sub >> 1);
          if (x < w && y < h) { write(p, 4 * (y * w + x), sample(now, at, x, y, j)); marched++; }
        }
      }
      p.forEach((d, i) => put(rays[i]!, d));
      e = dev.createCommandEncoder(); const v = (t: GPUTexture[]) => ({ a: t[0]!.createView(), b: t[1]!.createView(), t: t[2]!.createView() });
      kept.resolve(e, v(rays), rays[3]!.createView(), v(shown), now, was, n === 1 ? 1 : 0, o.most); dev.queue.submit([e.finish()]);
    }
    was = now;
    if (!o.keep.includes(n)) continue;
    const got = await read(shown[2]!), light: number[] = [], truth: number[] = [], truthTau: number[] = [], tent: number[] = [], one = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) one[y * w + x] = sample(now, at, x, y, sparseJitter(n)).light;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      light.push(got[4 * (y * w + x) + 1]!); let l = 0, k = 0, s = 0;
      for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) { const r = ray(now.obs, at, 2 * x + (a + .5) * .4, 2 * y + (b + .5) * .4); l += r.light / 25; k += r.tau / 25; }
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) s += (2 - Math.abs(a)) * (2 - Math.abs(b)) / 16 * one[Math.min(h - 1, Math.max(0, y + b)) * w + Math.min(w - 1, Math.max(0, x + a))]!;
      truth.push(l); truthTau.push(k); tent.push(s);
    }
    out.push({ n, rays: marched / (w * h), whole: whole / 8, light, truth, truthTau, tent });
  }
  return { out, errors };
}
(globalThis as Record<string, unknown>).run = run;
