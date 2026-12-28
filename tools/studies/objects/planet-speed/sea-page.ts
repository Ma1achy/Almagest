import { planetShaderPath } from './shader-path.mjs';
import { SeaRender } from '../../../../src/kinds/land/planet/sea/pass.gpu';
import { type SeaCamera, type SeaPlan, type SeaSky, type SeaSources } from '../../../../src/kinds/land/planet/sea/plan';
import { resolveWgslModule } from '../../../../src/engine/render/gpu/wgsl-modules';
declare const WGSL: Record<string, string>;
export function unpack(b: ArrayBuffer): any { const [n, p] = new Uint32Array(b, 0, 2) as unknown as [number, number], base = 8 + n + p; return JSON.parse(new TextDecoder().decode(new Uint8Array(b, 8, n)), (_, v) => (v && v.$ ? (v.$ === 'f' ? new Float32Array(b, base + v.at, v.n / 4) : new Uint16Array(b, base + v.at, v.n / 2)) : v)); }
const F = (x: number) => { const e = x >> 10 & 31, m = x & 1023, v = e ? 2 ** (e - 15) * (1 + m / 1024) : 2 ** -14 * m / 1024; return x & 0x8000 ? -v : v; };
export async function seaShot(o: { frames: number; dt: number; ss: number; out: string; spacing: number }) {
  const s = unpack(await (await fetch('/scene')).arrayBuffer()) as { plan: SeaPlan; sky: SeaSky; cam: SeaCamera; W: number; H: number; t: number; ride: boolean; clear: Uint16Array }, dev = await (await navigator.gpu.requestAdapter())!.requestDevice(), errors: string[] = []; dev.addEventListener('uncapturederror', e => { if (errors.length < 4) errors.push((e as GPUUncapturedErrorEvent).error.message); });
  const names = ['sea-patch', 'sea-fft', 'sea-mips', 'sea-foam', 'sea-mesh', 'sea-light'] as const, src = Object.fromEntries(names.map(k => [k, resolveWgslModule(planetShaderPath(k), WGSL)])) as SeaSources, w = s.W * o.ss, h = s.H * o.ss, cam = { ...s.cam, px: s.cam.px / o.ss }, t0 = performance.now(), built = await SeaRender.create(dev, src, s.plan, s.sky, w, h, o.spacing);
  if (!built.ok) return { errors: [...errors, built.error.message] };
  const sea = built.value; await dev.queue.onSubmittedWorkDone(); if (errors.length) return { errors };
  sea.warm(cam, s.t); await dev.queue.onSubmittedWorkDone(); const t1 = performance.now(); if (errors.length) return { errors };
  for (let n = 0; n < o.frames; n++) {
    const e = dev.createCommandEncoder(); sea.frame(e, cam, s.t + n * o.dt, n ? o.dt : 0); const row = Math.ceil(w * 8 / 256) * 256, b = dev.createBuffer({ size: row * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }); e.copyTextureToBuffer({ texture: sea.out }, { buffer: b, bytesPerRow: row }, [w, h]); dev.queue.submit([e.finish()]); await b.mapAsync(GPUMapMode.READ); if (errors.length) return { errors };
    const q = new Uint16Array(b.getMappedRange()), img = new Float32Array(s.W * s.H * 4), k = 1 / o.ss ** 2; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * row / 2 + x * 4, p = ((y / o.ss | 0) * s.W + (x / o.ss | 0)) * 4, a = F(q[i + 3]!); for (let c = 0; c < 3; c++) img[p + c]! += k * (a > 0.5 ? F(q[i + c]!) : F(s.clear[p + c]!)); img[p + 3]! += k * a; } b.destroy();
    const body = new Uint8Array(8 + img.byteLength); new Uint32Array(body.buffer, 0, 2).set([s.W, s.H]); body.set(new Uint8Array(img.buffer), 8); await fetch(`/out/${o.out}${o.frames > 1 ? '-' + String(n).padStart(3, '0') : ''}.lin`, { method: 'POST', body });
  }
  const lb = dev.createBuffer({ size: 8192, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), le = dev.createCommandEncoder(); le.copyBufferToBuffer(sea.levels, 0, lb, 0, 8192); dev.queue.submit([le.finish()]); await lb.mapAsync(GPUMapMode.READ); const lv = new Float32Array(lb.getMappedRange());
  return { fold: [0, 1, 2, 3].map(q => [20, 75, 200].map(b => +lv[q * 512 + b]!.toFixed(3))), sg: +s.plan.foam.sg.toFixed(4), ms: [t1 - t0, performance.now() - t1].map(Math.round), megabytes: Math.round(sea.bytes / 1048576), triangles: sea.triangles, bands: s.plan.bands.length, Hs: s.plan.Hs };
}
Object.assign(globalThis, { seaShot });
