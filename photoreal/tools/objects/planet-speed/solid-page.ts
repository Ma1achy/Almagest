// Browser side of the ground test: draws, asks for what is missing, takes pages, draws again, as the engine would.
import { type V3, airless, dot } from '../../../src/photometric/planet/data';
import { type Camera, DEFAULT, Planet, type Sources } from '../../../src/photometric/planet/planet';
import { type BakedPage, type PageKey, PAGE, Solid, type SolidLook, type SolidSources, wanted } from '../../../src/photometric/planet/solid';
import { resolveWgslModule } from '../../../src/photometric/gpu/wgsl-modules';
declare const WGSL: Record<string, string>;
export interface SolidShot { R: number; at: V3; alt: number; fwd: V3; up: V3; fov: number; star: V3; w: number; h: number; look: SolidLook; frames: number; mean: number; out: string; perFrame: number; layers: number }
const src = <T extends string>(...n: T[]) => Object.fromEntries(n.map(k => [k, resolveWgslModule(`${k}.wgsl`, WGSL)])) as Record<T, string>;
const ask = async (keys: PageKey[]): Promise<BakedPage[]> => { const r = await fetch('/pages', { method: 'POST', body: JSON.stringify(keys.map(k => [k.face, k.level, k.i, k.j])) }), b = await r.arrayBuffer(), one = 32 + PAGE * PAGE * 8; return keys.map((k, q) => { const h = new Float32Array(b, q * one, 8); return { ...k, mid: h[4]!, lo: h[5]!, hi: h[6]!, high: new Uint16Array(b, q * one + 32, PAGE * PAGE * 2), look: new Uint8Array(b, q * one + 32 + PAGE * PAGE * 4, PAGE * PAGE * 4) }; }); };
export async function solidShot(o: SolidShot) {
  const a = await navigator.gpu.requestAdapter(), dev = await a!.requestDevice(), errors: string[] = []; dev.addEventListener('uncapturederror', e => { if (errors.length < 4) errors.push((e as GPUUncapturedErrorEvent).error.message); });
  const base = await Planet.create(dev, src('air-view', 'cloud-light', 'cloud-march', 'cloud-resolve', 'planet-frame') as Sources, airless(o.R), [], new Int8Array(128 ** 3 * 4), o.w, o.h, { ...DEFAULT, solid: true }), g = await Solid.create(dev, base, src('solid-start', 'solid-trace', 'solid-seen') as SolidSources, o.look, o.layers, false, true);
  const cam: Camera = { at: o.at, alt: o.alt, fwd: o.fwd, up: o.up, fov: o.fov }, eye = o.at.map(x => x * (o.R + o.alt)) as V3; void dot;
  const worth = (k: PageKey) => -k.level; const first: PageKey[] = []; for (let l = 0; l < 2; l++) for (let f = 0; f < 6; f++) for (let i = 0; i < 2 ** l; i++) for (let j = 0; j < 2 ** l; j++) first.push({ face: f, level: l, i, j }); for (const p of await ask(first)) g.add(p, worth); void eye;
  const readBuf = async (b: GPUBuffer) => { const r = dev.createBuffer({ size: b.size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = dev.createCommandEncoder(); e.copyBufferToBuffer(b, 0, r, 0, b.size); dev.queue.submit([e.finish()]); await r.mapAsync(GPUMapMode.READ); const d = new Uint32Array(r.getMappedRange().slice(0)); r.destroy(); return d; };
  const sum = new Float32Array(o.w * o.h * 4), log: number[][] = []; let got = 0, stats: number[] = [], pages = first.length, quiet = 0;
  for (let n = 0; n < 400; n++) {
    const e = dev.createCommandEncoder(); base.frame(e, cam, o.star, n, quiet > 0); g.frame(e, o.at, o.star); dev.queue.submit([e.finish()]); const d = await readBuf(g.ask); if (errors.length) return { errors };
    const w = wanted(d).filter(k => !g.has(k)); log.push([w.length, d[0]!]); stats = [d[5]!, d[2]!, d[4]!, d[3]!];
    if (w.length) { const take = w.slice(0, o.perFrame); for (const p of await ask(take)) g.add(p, worth); pages += take.length; quiet = 0; continue; }
    if (g.pending) continue; if (++quiet < 16) continue;                          // sixteen quiet frames: every pixel has had its turn to ask
    const t = g.light, row = Math.ceil(o.w * 8 / 256) * 256, b = dev.createBuffer({ size: row * o.h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), c = dev.createCommandEncoder(); c.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: row }, [o.w, o.h]); dev.queue.submit([c.finish()]); await b.mapAsync(GPUMapMode.READ); const s = new Uint16Array(b.getMappedRange());
    for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w * 4; x++) { const q = s[y * row / 2 + x]!, E = q >> 10 & 31, m = q & 1023; sum[y * o.w * 4 + x]! += (E ? 2 ** (E - 15) * (1 + m / 1024) : 2 ** -14 * m / 1024) / o.mean; } b.destroy(); if (++got >= o.mean) break;
  }
  const body = new Uint8Array(8 + sum.byteLength); new Uint32Array(body.buffer, 0, 2).set([o.w, o.h]); body.set(new Uint8Array(sum.buffer), 8); await fetch(`/out/${o.out}`, { method: 'POST', body });
  return { frames: log.length, pages, wantedFirst: log.slice(0, 12).map(x => x[0]), stepsPerRay: +(stats[1]! / stats[0]!).toFixed(2), looksPerHit: +(stats[3]! / stats[2]!).toFixed(1), megabytes: Math.round((g.bytes + base.bytes) / 1048576) };
}
Object.assign(globalThis, { solidShot });
