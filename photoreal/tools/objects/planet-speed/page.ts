// Runs in the browser: builds the planet from exported maps and draws frames. Used by shot.mjs (software driver) and timing.html (real hardware).
import { type PageData, type V3, LIGHT, billowBlock, eastNorth, lin, lonlat, readAir, readPage, skipMaps } from '../../../src/photometric/planet/data';
import { CHEAP, type Camera, DEFAULT, Planet, REFERENCE, type Settings, type Sources } from '../../../src/photometric/planet/planet';
import { resolveWgslModule } from '../../../src/photometric/gpu/wgsl-modules';
declare const WGSL: Record<string, string>;
export interface ViewSpec { w: number; h: number; lon: number; lat: number; alt: number; fov: number; pitch: number; head: number; el: number; az: number; gpu: string }
const SETS: Record<string, Settings> = { reference: REFERENCE, default: DEFAULT, cheap: CHEAP };
export function camera(v: ViewSpec): { cam: Camera; star: V3 } {
  const at = lonlat(v.lon, v.lat), [e, n] = eastNorth(at), r = (x: number) => x * Math.PI / 180, p = r(v.pitch), h = r(v.head), f = lin([Math.cos(h), n], [Math.sin(h), e]);
  return { cam: { at, alt: v.alt, fov: r(v.fov), fwd: lin([Math.sin(p), at], [Math.cos(p), f]), up: lin([Math.cos(p), at], [-Math.sin(p), f]) }, star: lin([Math.sin(r(v.el)), at], [Math.cos(r(v.el)) * Math.cos(r(v.az)), n], [Math.cos(r(v.el)) * Math.sin(r(v.az)), e]) };
}
const get = async (u: string) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u} ${r.status}`); return r.arrayBuffer(); };
export async function open(name: string, v: ViewSpec, set: string, over: Partial<Settings>, scale = 1) {
  const adapter = await navigator.gpu.requestAdapter(); if (!adapter) throw new Error('no WebGPU');
  const ts = adapter.features.has('timestamp-query'); const dev = await adapter.requestDevice({ requiredFeatures: ts ? ['timestamp-query'] : [] }); const errors: string[] = []; dev.addEventListener('uncapturederror', e => { if (errors.length < 4) errors.push((e as GPUUncapturedErrorEvent).error.message); });
  const pages: PageData[] = []; for (let i = 0; i < v.gpu.split(',').length; i++) pages.push(readPage(await get(`/work/${name}-${i}.page`)));
  const air = readAir(await get('/work/air_earth.bin')); skipMaps(pages, air.radius);
  const src = Object.fromEntries(['air-view', 'cloud-light', 'cloud-march', 'cloud-resolve', 'planet-frame'].map(k => [k, resolveWgslModule(`${k}.wgsl`, WGSL)])) as Sources, w = Math.round(v.w * scale), h = Math.round(v.h * scale);
  const planet = await Planet.create(dev, src, air, pages, billowBlock(), w, h, { ...SETS[set]!, ...over });
  return { dev, planet, w, h, errors, ts };
}
const read = async (dev: GPUDevice, t: GPUTexture) => {
  const row = Math.ceil(t.width * 8 / 256) * 256, b = dev.createBuffer({ size: row * t.height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = dev.createCommandEncoder(); e.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: row }, [t.width, t.height]); dev.queue.submit([e.finish()]);
  await b.mapAsync(GPUMapMode.READ); const s = new Uint16Array(b.getMappedRange().slice(0)); b.destroy(); const o = new Float32Array(t.width * t.height * 4), F = (x: number) => { const e = x >> 10 & 31, m = x & 1023, v = e ? 2 ** (e - 15) * (1 + m / 1024) : 2 ** -14 * m / 1024; return (x & 0x8000 ? -v : v) / LIGHT; };
  for (let y = 0; y < t.height; y++) for (let x = 0; x < t.width * 4; x++) o[y * t.width * 4 + x] = F(s[y * row / 2 + x]!) * (x % 4 === 3 ? LIGHT : 1); return o;
};
const counts = async (dev: GPUDevice, b: GPUBuffer) => { const r = dev.createBuffer({ size: 32, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = dev.createCommandEncoder(); e.copyBufferToBuffer(b, 0, r, 0, 32); dev.queue.submit([e.finish()]); await r.mapAsync(GPUMapMode.READ); return [...new Uint32Array(r.getMappedRange())]; };
const post = (n: string, w: number, h: number, d: Float32Array) => { const b = new Uint8Array(8 + d.byteLength); new Uint32Array(b.buffer, 0, 2).set([w, h]); b.set(new Uint8Array(d.buffer), 8); return fetch(`/out/${n}`, { method: 'POST', body: b }); };
/** Still: frames build up and the last `mean` are averaged. path: camera moves; every frame is written. */
export async function shot(o: { name: string; view: ViewSpec; set: string; over: Partial<Settings>; scale: number; frames: number; mean: number; out: string; to?: Partial<ViewSpec>; keep?: number[] }) {
  const t0 = performance.now(), { dev, planet, w, h, errors } = await open(o.name, o.view, o.set, o.over, o.scale), t1 = performance.now(), sum = new Float32Array(w * h * 4);
  for (let n = 0; n < o.frames; n++) {
    const x = o.frames > 1 ? n / (o.frames - 1) : 0, v = { ...o.view }; if (o.to) for (const k of Object.keys(o.to) as (keyof ViewSpec)[]) (v as Record<string, unknown>)[k] = k === 'alt' ? (o.view.alt) * ((o.to.alt!) / o.view.alt) ** x : (o.view[k] as number) + ((o.to[k] as number) - (o.view[k] as number)) * x;
    const { cam, star } = camera(v), e = dev.createCommandEncoder(); planet.frame(e, cam, star, n, !o.to, o.to ? !o.keep || o.keep.includes(n) : n >= o.frames - o.mean); dev.queue.submit([e.finish()]); await dev.queue.onSubmittedWorkDone(); if (errors.length) return { errors };
    if (o.to) { if (!o.keep || o.keep.includes(n)) await post(`${o.out}-${String(n).padStart(3, '0')}.lin`, w, h, await read(dev, planet.out)); } else if (n >= o.frames - o.mean) { const d = await read(dev, planet.out); for (let i = 0; i < d.length; i++) sum[i]! += d[i]! / o.mean; }
  }
  if (!o.to) await post(`${o.out}.lin`, w, h, sum); return { ms: [t1 - t0, performance.now() - t1].map(Math.round), megabytes: Math.round(planet.bytes / 1048576), counts: await counts(dev, planet.tally), pixels: w * h };
}
Object.assign(globalThis, { shot, open, camera });
