import { planetShaderPath } from './shader-path.mjs';
import { type PageData, type Vector3, LIGHT, billowBlock, eastNorth, lin, lonlat, readAir, readPage, skipMaps } from '../../../../src/kinds/land/planet/data';
import { Planet } from '../../../../src/kinds/land/planet/layer.gpu';
import { CHEAP, type Camera, DEFAULT, REFERENCE, type Settings, type Sources } from '../../../../src/kinds/land/planet/settings';
import { Solid } from '../../../../src/kinds/land/planet/solid/pass.gpu';
import { type BakedPage, type PageKey, PAGE, type SolidSources, wanted } from '../../../../src/kinds/land/planet/solid/pages';
import { resolveWgslModule } from '../../../../src/engine/render/gpu/wgsl-modules';
declare const WGSL: Record<string, string>;
export interface ViewSpec { w: number; h: number; lon: number; lat: number; alt: number; fov: number; pitch: number; head: number; el: number; az: number; gpu: string }
const SETS: Record<string, Settings> = { reference: REFERENCE, default: DEFAULT, cheap: CHEAP };
export function camera(v: ViewSpec): { cam: Camera; star: Vector3 } {
  const at = lonlat(v.lon, v.lat), [e, n] = eastNorth(at), r = (x: number) => x * Math.PI / 180, p = r(v.pitch), h = r(v.head), f = lin([Math.cos(h), n], [Math.sin(h), e]);
  return { cam: { at, alt: v.alt, fov: r(v.fov), fwd: lin([Math.sin(p), at], [Math.cos(p), f]), up: lin([Math.cos(p), at], [-Math.sin(p), f]) }, star: lin([Math.sin(r(v.el)), at], [Math.cos(r(v.el)) * Math.cos(r(v.az)), n], [Math.cos(r(v.el)) * Math.sin(r(v.az)), e]) };
}
const get = async (u: string) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u} ${r.status}`); return r.arrayBuffer(); };
const bake = async (keys: PageKey[]): Promise<BakedPage[]> => { const r = await fetch('/pages', { method: 'POST', body: JSON.stringify(keys.map(k => [k.face, k.level, k.i, k.j])) }), b = await r.arrayBuffer(), one = 32 + PAGE * PAGE * 8; return keys.map((k, q) => { const h = new Float32Array(b, q * one, 8); return { ...k, mid: h[4]!, lo: h[5]!, hi: h[6]!, high: new Uint16Array(b, q * one + 32, PAGE * PAGE * 2), look: new Uint8Array(b, q * one + 32 + PAGE * PAGE * 4, PAGE * PAGE * 4) }; }); };
export interface Ground { top: number; detail: number; layers: number; sea: boolean; per: number }
export async function ground(dev: GPUDevice, planet: Planet, g: Ground, count: boolean) {
  const src = Object.fromEntries(['solid-start', 'solid-trace', 'solid-seen'].map(k => [k, resolveWgslModule(planetShaderPath(k), WGSL)])) as SolidSources, s = await Solid.create(dev, planet, src, { top: g.top, detail: g.detail, finest: 24, soil: false, surge: 0, width: 0.06, star: 0.00465, sea: g.sea }, g.layers, true, count);
  const first: PageKey[] = []; for (let l = 0; l < 2; l++) for (let f = 0; f < 6; f++) for (let i = 0; i < 2 ** l; i++) for (let j = 0; j < 2 ** l; j++) first.push({ face: f, level: l, i, j }); for (const p of await bake(first)) s.add(p, k => -k.level); return s;
}
export async function settle(dev: GPUDevice, planet: Planet, s: Solid, v: ViewSpec, per: number) {
  const { cam, star } = camera(v); let pages = 0, frames = 0, quiet = 0, still = false, last: Uint32Array | null = null; while (quiet < 16 && frames < 600) { const e = dev.createCommandEncoder(); planet.frame(e, cam, star, frames, false, false, undefined, false); const idle = still && s.pending > 8; s.frame(e, cam.at, star, undefined, !idle); if (idle) { dev.queue.submit([e.finish()]); await dev.queue.onSubmittedWorkDone(); frames++; continue; } const b = dev.createBuffer({ size: s.ask.size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }); e.copyBufferToBuffer(s.ask, 0, b, 0, b.size); dev.queue.submit([e.finish()]); await b.mapAsync(GPUMapMode.READ); const d = new Uint32Array(b.getMappedRange().slice(0)); b.destroy(); frames++; last = d; const w = wanted(d).filter(k => s.wants(k)); still = !w.length; if (w.length) { const t = w.slice(0, per); for (const p of await bake(t)) s.add(p, k => -k.level); pages += t.length; quiet = 0; } else if (!s.pending) quiet++; }
  planet.cut(); return { pages, refused: s.refused.size, held: s.used, of: s.capacity, highest: s.highest, frames, stepsPerRay: last ? +(last[2]! / Math.max(last[5]!, 1)).toFixed(2) : 0, looksPerHit: last ? +(last[3]! / Math.max(last[4]!, 1)).toFixed(1) : 0 };
}
export async function open(name: string, v: ViewSpec, set: string, over: Partial<Settings>, scale = 1) {
  const adapter = await navigator.gpu.requestAdapter(); if (!adapter) throw new Error('no WebGPU');
  const ts = adapter.features.has('timestamp-query'); const dev = await adapter.requestDevice({ requiredFeatures: ts ? ['timestamp-query'] : [] }); const errors: string[] = []; dev.addEventListener('uncapturederror', e => { if (errors.length < 4) errors.push((e as GPUUncapturedErrorEvent).error.message); });
  const pages: PageData[] = []; for (let i = 0; i < v.gpu.split(',').length; i++) pages.push(readPage(await get(`/work/${name}-${i}.page`)));
  const src = Object.fromEntries(['air-view', 'cloud-light', 'cloud-march', 'cloud-resolve', 'planet-frame'].map(k => [k, resolveWgslModule(planetShaderPath(k), WGSL)])) as Sources, w = Math.round(v.w * scale), h = Math.round(v.h * scale);
  const air = readAir(await get('/work/air_earth.bin'));
  if (!air.ok) return { dev, w, h, errors: [...errors, air.error.message], ts };
  skipMaps(pages, air.value.radius);
  const built = await Planet.create(dev, src, air.value, pages, billowBlock(), w, h, { ...SETS[set]!, ...over });
  if (!built.ok) return { dev, w, h, errors: [...errors, built.error.message], ts };
  return { dev, planet: built.value, w, h, errors, ts };
}
const read = async (dev: GPUDevice, t: GPUTexture) => {
  const row = Math.ceil(t.width * 8 / 256) * 256, b = dev.createBuffer({ size: row * t.height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = dev.createCommandEncoder(); e.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: row }, [t.width, t.height]); dev.queue.submit([e.finish()]);
  await b.mapAsync(GPUMapMode.READ); const s = new Uint16Array(b.getMappedRange().slice(0)); b.destroy(); const o = new Float32Array(t.width * t.height * 4), F = (x: number) => { const e = x >> 10 & 31, m = x & 1023, v = e ? 2 ** (e - 15) * (1 + m / 1024) : 2 ** -14 * m / 1024; return (x & 0x8000 ? -v : v) / LIGHT; };
  for (let y = 0; y < t.height; y++) for (let x = 0; x < t.width * 4; x++) o[y * t.width * 4 + x] = F(s[y * row / 2 + x]!) * (x % 4 === 3 ? LIGHT : 1); return o;
};
const counts = async (dev: GPUDevice, b: GPUBuffer) => { const r = dev.createBuffer({ size: 32, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = dev.createCommandEncoder(); e.copyBufferToBuffer(b, 0, r, 0, 32); dev.queue.submit([e.finish()]); await r.mapAsync(GPUMapMode.READ); return [...new Uint32Array(r.getMappedRange())]; };
const post = (n: string, w: number, h: number, d: Float32Array) => { const b = new Uint8Array(8 + d.byteLength); new Uint32Array(b.buffer, 0, 2).set([w, h]); b.set(new Uint8Array(d.buffer), 8); return fetch(`/out/${n}`, { method: 'POST', body: b }); };
export async function shot(o: { name: string; view: ViewSpec; set: string; over: Partial<Settings>; scale: number; frames: number; mean: number; out: string; to?: Partial<ViewSpec>; keep?: number[]; ground?: Ground }) {
  const t0 = performance.now(), { dev, planet, w, h, errors } = await open(o.name, o.view, o.set, o.over, o.scale), t1 = performance.now(), sum = new Float32Array(w * h * 4); if (!planet) return { errors }; const sol = o.ground ? await ground(dev, planet, o.ground, true) : null, first = sol ? await settle(dev, planet, sol, o.view, o.ground!.per) : undefined; if (errors.length) return { errors };
  for (let n = 0; n < o.frames; n++) {
    const x = o.frames > 1 ? n / (o.frames - 1) : 0, v = { ...o.view }; if (o.to) for (const k of Object.keys(o.to) as (keyof ViewSpec)[]) (v as Record<string, unknown>)[k] = k === 'alt' ? (o.view.alt) * ((o.to.alt!) / o.view.alt) ** x : (o.view[k] as number) + ((o.to[k] as number) - (o.view[k] as number)) * x;
    const { cam, star } = camera(v), e = dev.createCommandEncoder(); planet.frame(e, cam, star, n, !o.to, false, undefined, false); sol?.frame(e, cam.at, star); planet.passes(e, n, o.to ? !o.keep || o.keep.includes(n) : n >= o.frames - o.mean); dev.queue.submit([e.finish()]); await dev.queue.onSubmittedWorkDone(); if (errors.length) return { errors };
    if (o.to) { if (!o.keep || o.keep.includes(n)) await post(`${o.out}-${String(n).padStart(3, '0')}.lin`, w, h, await read(dev, planet.out)); } else if (n >= o.frames - o.mean) { const d = await read(dev, planet.out); for (let i = 0; i < d.length; i++) sum[i]! += d[i]! / o.mean; }
  }
  if (!o.to) await post(`${o.out}.lin`, w, h, sum); return { ms: [t1 - t0, performance.now() - t1].map(Math.round), megabytes: Math.round(planet.bytes / 1048576), ground: first, counts: await counts(dev, planet.tally), pixels: w * h };
}
Object.assign(globalThis, { shot, open, camera });
