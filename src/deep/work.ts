/** Lays a place inside a giant, away from the page, in a worker: the wide cells, the light in them, then fine blocks of cloud and of light as rays ask for them. */
import { spawn } from '../core/spawn';
import { blocks, fine, flash, level, LEVELS, light, lumps, planet, star, suns } from './core';
import { readSite, type Site, type SiteHead } from './site';

/** From lines told in tools/planetary/deep-site.py: places by name. */
export const SITES: Record<string, () => URL> = { wake: () => new URL('./sites/wake.site', import.meta.url) };
/** `sun`: toward the star at the place, east, north, up. */
export type DeepAsk = { open: { file: ArrayBuffer; sun: readonly number[] } } | { close: true } | { level: number } | { star: number } | { blocks: readonly number[]; of: number } | { light: readonly number[]; of: number; anew: boolean } | { flash: Float32Array } | { lumps: true };
export interface Kept { /** Four of the eight colours, and how the logs of the others follow from theirs: four shares and what is added, eight rows. */ colours: number[]; law: number[] }
/** For the page: a level's light in half floats, four colours a cell, x first, then y, then z; the way it streams, three times over, in whole numbers to 127. */
export interface LightMade { beam: Uint16Array<ArrayBuffer>; soft: Uint16Array<ArrayBuffer>; flow: Int8Array<ArrayBuffer>; layers: number; left: number; beamLaw: Kept; softLaw: Kept }
export interface DeepMade { head?: SiteHead; numbers?: Float32Array<ArrayBuffer>; pages?: Float32Array<ArrayBuffer>[]; words?: Uint32Array<ArrayBuffer>; light?: LightMade; near?: { beam: Uint16Array<ArrayBuffer>; soft: Uint16Array<ArrayBuffer>; flow: Int8Array<ArrayBuffer> }; floats?: Float32Array }

let site: Site | null = null, laws: { beam: Kept; soft: Kept } | null = null;
/** Colours that are held, of .40 .44 .48 .52 .56 .60 .64 .69 um; the others follow within a hundredth or two (tools/planetary/deep-colours.py). */
export const HELD = { beam: [0, 2, 4, 7], soft: [0, 2, 4, 7] } as const;
/** The law from the light itself, weighed by how bright it is. */
export function lawOf(light: Float32Array, from: number, colours: readonly number[]): Kept {
  const n = light.length / 19, step = Math.max(1, Math.floor(n / 20000)), A = Array.from({ length: 5 }, () => new Float64Array(5)), B = Array.from({ length: 8 }, () => new Float64Array(5)); let top = 0; for (let i = 0; i < n; i += step) top = Math.max(top, light[19 * i + from + 4]!);
  for (let i = 0; i < n; i += step) {
    const v = Array.from({ length: 8 }, (_, b) => light[19 * i + from + b]!); if (v[4]! < 1e-4 * top) continue; const w = v[4]! / top, y = v.map(x => Math.log(Math.max(x, 1e-7))), x = [...colours.map(c => y[c]!), 1];
    for (let a = 0; a < 5; a++) { for (let b = 0; b < 5; b++) A[a]![b]! += w * x[a]! * x[b]!; for (let b = 0; b < 8; b++) B[b]![a]! += w * x[a]! * y[b]!; }
  }
  for (let a = 0; a < 5; a++) A[a]![a]! += 1e-9 * (A[a]![a]! + 1e-9);
  const law = B.flatMap((r, b) => { const at = colours.indexOf(b); if (at >= 0) return [0, 1, 2, 3, 4].map(k => Number(k === at)); const M = A.map((q, k) => [...q, r[k]!]); for (let i = 0; i < 5; i++) { let p = i; for (let k = i; k < 5; k++) if (Math.abs(M[k]![i]!) > Math.abs(M[p]![i]!)) p = k; [M[i], M[p]] = [M[p]!, M[i]!]; for (let k = 0; k < 5; k++) if (k !== i) { const f = M[k]![i]! / M[i]![i]!; for (let j = i; j < 6; j++) M[k]![j]! -= f * M[i]![j]!; } } return M.map((q, i) => q[5]! / q[i]!); });
  return { colours: [...colours], law };
}
const F = new Float32Array(1), U = new Uint32Array(F.buffer);
const half = (x: number) => { F[0] = Math.min(x, 65000); const u = U[0]!, e = (u >> 23 & 255) - 112; return e <= 0 ? e < -10 ? 0 : (u & 0x7fffff | 0x800000) >> 14 - e : e << 10 | u >> 13 & 1023; };
export function lightMade(light: Float32Array, n: number, left: number, law: { beam: Kept; soft: Kept }): LightMade {
  const cells = light.length / 19, layers = cells / n / n, beam = new Uint16Array(4 * cells), soft = new Uint16Array(4 * cells), flow = new Int8Array(4 * cells);
  for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++) for (let z = 0; z < layers; z++, i++) { const o = 4 * ((z * n + y) * n + x), a = 19 * i; for (let k = 0; k < 4; k++) { beam[o + k] = half(light[a + law.beam.colours[k]!]!); soft[o + k] = half(light[a + 8 + law.soft.colours[k]!]!); } for (let k = 0; k < 3; k++) flow[o + k] = Math.round(127 * Math.min(Math.max(3 * light[a + 16 + k]!, -1), 1)); }
  return { beam, soft, flow, layers, left, beamLaw: law.beam, softLaw: law.soft };
}
/** Blocks of light for the page, 64 places each, x first, as `lightMade` has them. */
export function nearMade(l: Float32Array, law: { beam: Kept; soft: Kept }): NonNullable<DeepMade['near']> {
  const n = l.length / 19, beam = new Uint16Array(4 * n), soft = new Uint16Array(4 * n), flow = new Int8Array(4 * n);
  for (let i = 0; i < n; i++) { for (let k = 0; k < 4; k++) { beam[4 * i + k] = half(l[19 * i + law.beam.colours[k]!]!); soft[4 * i + k] = half(l[19 * i + 8 + law.soft.colours[k]!]!); } for (let k = 0; k < 3; k++) flow[4 * i + k] = Math.round(127 * Math.min(Math.max(3 * l[19 * i + 16 + k]!, -1), 1)); }
  return { beam, soft, flow };
}
export async function deepWork(ask: DeepAsk): Promise<DeepMade> {
  if ('open' in ask) { site = await readSite(ask.open.file); laws = null; planet(site, ask.open.sun); return { head: site.head, numbers: site.numbers.slice(), pages: site.pages.map(p => p.slice()) }; }
  if ('close' in ask) { for (let l = 0; l < LEVELS.length; l++) if (LEVELS[l]!.step > 1) fine(site!, l); suns(site!); return {}; }
  if ('light' in ask) return { near: nearMade(light(ask.of, ask.light, ask.anew), laws!) };
  if ('level' in ask) return { words: level(site!, ask.level) };
  if ('star' in ask) { const { light, left } = star(ask.star); laws ??= { beam: lawOf(light, 0, HELD.beam), soft: lawOf(light, 8, HELD.soft) }; return { light: lightMade(light, LEVELS[ask.star]!.ln, left, laws) }; }
  if ('blocks' in ask) return { words: blocks(ask.of, ask.blocks) };
  if ('flash' in ask) return { floats: flash(ask.flash) };
  return { floats: lumps() };
}
/** The worker. Without one, as in tests, the work is done here, one place at a time. */
export class DeepWorker {
  private worker: Worker | null = null; private last = 0; private readonly waits = new Map<number, { done: (d: DeepMade) => void; lost: (e: Error) => void }>();
  constructor(private readonly name: string) {}
  ask(ask: DeepAsk): Promise<DeepMade> {
    if (typeof Worker === 'undefined') return deepWork(ask);
    if (!this.worker) {
      this.worker = spawn(this.name, () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), why => { const all = [...this.waits.values()]; this.drop(); for (const w of all) w.lost(Error(why)); });
      this.worker.onmessage = ({ data }: MessageEvent<{ id: number; made?: DeepMade; fault?: string }>) => { const w = this.waits.get(data.id); this.waits.delete(data.id); if (data.fault) w?.lost(Error(data.fault)); else w?.done(data.made!); };
    }
    return new Promise((done, lost) => { const id = ++this.last; this.waits.set(id, { done, lost }); this.worker!.postMessage({ id, ask }); });
  }
  drop(): void { this.waits.clear(); this.worker?.terminate(); this.worker = null; }
}
