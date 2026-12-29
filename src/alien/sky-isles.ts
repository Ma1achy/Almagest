/**
 * The Sundered Table (cloud/sky-islands): floating land with a past, what grows and hangs on it, its bridges, and the wooded land below. By its own maker in Rust (old/sky-islands/core): rock, roots, vines, bridges and birds come
 * as shapes; its trees and small plants come by name and place, for the engine and the shared generators have these; falling water and cloud are the engine's mist. Imagined.
 */
import { wasmCore } from '../engine/wasm';
import { flora } from './old/alien-lands/isle.ts';
import { world } from './old/alien-lands/world.ts';
import { Mesh, Scene, type Affine, type V3 } from './old/living-ground/kit.ts';
import { plant } from './old/living-ground/plants.ts';
import './old/living-ground/herbs.ts';
import { BUSHES, SPECIES } from './old/living-ground/species.ts';
import type { Stem } from './old/living-ground/place.ts';

interface Core { memory: WebAssembly.Memory; room(n: number): number; at(): number; plant_names(n: number): void; stand(n: number): number; camera(n: number): void; high(x: number, y: number): number; tone(x: number, y: number, z: number, gx: number, gy: number, fine: number): void }
const core = wasmCore<Core>('sky isles', () => new URL('./sky-isles.wasm', import.meta.url), 'a795eedeb9c8');
/** A whole picture takes some gigabytes: each has a memory of its own, let go when its things are handed over. The land below stays with `core`. */
const whole = wasmCore<Core>('sky isles, a picture', () => new URL('./sky-isles.wasm', import.meta.url), 'a795eedeb9c8');
export const tableHere = (onHere?: () => void): boolean => core.here(onHere);
export const tableSoon = (): Promise<void> => core.soon();
/** Its pictures (views.rs). */
export const TABLE = ['wide', 'bridge', 'ledge', 'close', 'below', 'evening', 'life'] as const;
export type TableView = typeof TABLE[number];

const AGES = [0.3, 0.75, 1.05] as const;
const TREES = ['holm-1', 'holm-3', 'holm-4', 'holm-2', 'tree-fern', 'fig'], SHRUBS = ['rhododendron', 'laurel-understory', 'hazel'];
const HERBS = ['fern', 'nest-fern', 'bromeliad', 'tree-orchid', 'moss', 'feather-moss', 'haircap', 'beard-lichen', 'ivy', 'philodendron', 'heliconia', 'begonia', 'ginger', 'sedge', 'saxifrage', 'seedling', 'tussock', 'twigs', 'harebell', 'dusk-fern'];
/** Every plant by the name the old program had it under (sky-islands/stock.ts): tree/age/variant/1, shrub/variant, herb/variant/fineness. */
const NAMES: readonly string[] = [...TREES.flatMap(k => AGES.flatMap((_, q) => [0, 1].map(v => `${k}/${q}/${v}/1`))), ...SHRUBS.flatMap(k => [0, 1, 2].map(v => `${k}/${v}`)), ...HERBS.flatMap(k => [1, 2].flatMap(f => [0, 1, 2, 3].map(v => `${k}/${v}/${f}`)))];
const put = (c: Core, text: string): number => { const b = new TextEncoder().encode(text), to = c.room(b.length) >>> 0; new Uint8Array(c.memory.buffer, to, b.length).set(b); return b.length; };

/** Dark and pale stone apart, for a corner holds its colour in small steps; and roughness in three. */
const TONES = [0.1, 0.35] as const, ROUGH = [0.3, 0.6, 0.9] as const;
export interface TableScene { scene: Scene; view: Record<string, unknown>; counts: number[] }
export function tableScene(v: TableView, words: Readonly<Record<string, string>> = {}): TableScene {
  let w: Uint32Array<ArrayBuffer>; try { w = whole.ask(c => { c.plant_names(put(c, NAMES.join('\n'))); const n = c.stand(put(c, [v, ...Object.entries(words).map(([k, x]) => `${k}=${x}`)].join('\n'))); /* over 2 GB an address comes out of wasm with a minus */ return new Uint32Array(c.memory.buffer, c.at() >>> 0, n).slice(); }); } finally { whole.drop(); }
  const f = new Float32Array(w.buffer);
  let i = 0; const one = () => f[i++]!, three = (): V3 => [one(), one(), one()], many = () => w[i++]!, frame = (): Affine => Array.from({ length: 12 }, one);
  const eye = three(), look = three(), fov = one(), sun = [one(), one()]; one(); one(); one(); const level = one(), sc = new Scene();
  const mats = Array.from({ length: many() }, () => { const [kind, r, g, b, tr, tg, tb, rough, f0, vein, nv, tex, bump, moss, spot, lichen] = Array.from({ length: 16 }, one) as [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number]; return { kind, refl: [r, g, b] as V3, tran: [tr, tg, tb] as V3, rough, f0, vein, nv, tex, bump, moss, spot, lichen }; });
  const own = (t: number, r: number) => sc.material(`table stone ${t} ${r}`, () => ({ kind: 4, refl: [TONES[t]!, TONES[t]!, TONES[t]!], rough: ROUGH[r]!, f0: 0.035 })), stuff = (k: number) => sc.material(`table ${k}`, () => mats[k]!);
  const shapes = Array.from({ length: many() }, (): number => {
    const dressed = many() === 1, nv = many(), nt = many(), p = i, n = i + 3 * nv, M = new Mesh(); i += 6 * nv; const c = i; i += (dressed ? 4 : 3) * nv; const tri = i; i += 3 * nt; const mat = i; i += nt;
    const at = (o: number): V3 => [f[o]!, f[o + 1]!, f[o + 2]!];
    if (!dressed) {
      for (let k = 0; k < nv; k++) { const q = w[c + 3 * k + 2]!; M.vert(at(p + 3 * k), at(n + 3 * k), f[c + 3 * k]!, f[c + 3 * k + 1]!, [(q & 255) / 128, (q >>> 8 & 255) / 128, (q >>> 16 & 255) / 128], (q >>> 24) / 128); }
      for (let t = 0; t < nt; t++) M.tri(w[tri + 3 * t]!, w[tri + 3 * t + 1]!, w[tri + 3 * t + 2]!, stuff(w[mat + t]!));
      return sc.single(M);
    }
    const seen = new Map<number, number>();
    for (let t = 0; t < nt; t++) {
      const q = [w[tri + 3 * t]!, w[tri + 3 * t + 1]!, w[tri + 3 * t + 2]!], tone = Math.max(...q.flatMap(k => [0, 1, 2].map(a => f[c + 4 * k + a]!))) > 1.95 * TONES[0] ? 1 : 0, rough = q.reduce((a, k) => a + f[c + 4 * k + 3]! / 3, 0), r = ROUGH.reduce((a, x, j) => Math.abs(x - rough) < Math.abs(ROUGH[a]! - rough) ? j : a, 0);
      const [a, b, d] = q.map(k => { const id = 2 * k + tone; let to = seen.get(id); if (to === undefined) seen.set(id, to = M.vert(at(p + 3 * k), at(n + 3 * k), 0, 0, [0, 1, 2].map(a => f[c + 4 * k + a]! / TONES[tone]!) as unknown as V3)); return to; }) as [number, number, number]; M.tri(a, b, d, own(tone, r));
    }
    return sc.single(M);
  });
  for (let n = many(); n > 0; n--) { const o = many(), m = frame(); sc.put(shapes[o]!, m, three()); }
  const F = flora(world('holm', { imaginedLife: true, imaginedLand: true })), look2 = { star: F.star }, stems: Stem[] = [], herb = new Map<string, number>();
  for (let n = many(), k = 0; n > 0; n--, k++) {
    const name = NAMES[many()]!, m = frame(), tint = three(), part = name.split('/'), kind = part[0]!, size = Math.hypot(m[0]!, m[4]!, m[8]!), S = SPECIES[kind] ?? BUSHES[kind];
    if (S && !HERBS.includes(kind)) {
      // The engine grows trees by age and has no smaller copy of one: a copy at 0.8 of its size is a younger tree.
      const bush = SHRUBS.includes(kind), [age, crowd, seed] = bush ? [0.6 + 0.25 * Number(part[1]), 0, 5 + Number(part[1])] : [AGES[Number(part[1])]!, 0.5 * Number(part[2]), 11 + 7 * Number(part[2]) + Number(part[1])];
      stems.push({ x: m[3]!, y: m[7]!, z: m[11]!, S, age: age * size, crowd, side: [1, 0, 0], lean: Math.hypot(m[2]!, m[6]!) / size, yaw: Math.atan2(m[4]!, m[0]!), id: 100003 * k + seed, R: (S as { R?: number }).R ?? 3, bush, T: 21, wet: 0.7 });
    } else { let o = herb.get(name); if (o === undefined) herb.set(name, o = plant(sc, kind, Number(part[1]), Number(part[2]), look2)); sc.put(o, m, tint); }
  }
  if (stems.length) sc.trees.push({ stems, look: look2 as never, looks: undefined, browse: undefined, place: { g: F.g } });
  for (let n = many(); n > 0; n--) { const c = three(), out = three(), half = one(), q = one(), high = one(), seed = one(); sc.fog.push({ kind: 1, c, r: [half, 128, high], dens: q / (2 * half), size: 1.2 + 0.8 * q ** 0.3, seed: seed % 97, q: [out[0], out[1], G, 0, WIND[0], WIND[1]] }); }
  for (let n = many(); n > 0; n--) { const c = three(), r = three(), dens = one(); sc.fog.push({ kind: 0, c, r, dens, size: 0.7 * r[0], seed: n, q: [0] }); }
  if (level > 0) { const d = Math.hypot(look[0] - eye[0], look[1] - eye[1]) || 1; sc.fog.push({ kind: 2, c: [eye[0] + 3800 * (look[0] - eye[0]) / d, eye[1] + 3800 * (look[1] - eye[1]) / d, level / 2], r: [5200, 5200, level / 2 + 90], dens: 0.0065, size: 310, seed: 9 }); }
  return { scene: sc, view: { eye, look, fov, size: [1920, 1080], sun, suns: [] }, counts: Array.from({ length: many() }, one) };
}
/** Where a picture was made from, without setting its things out. */
export function tableCamera(v: TableView): Record<string, unknown> { return core.ask(c => { c.camera(put(c, v)); const f = [...new Float32Array(c.memory.buffer, c.at(), 9)]; return { eye: f.slice(0, 3), look: f.slice(3, 6), fov: f[6]!, size: [1920, 1080], sun: [f[7]!, f[8]!], suns: [] }; }); }
/** Its pull, m/s2, and its wind, m/s (place.rs, views.rs). */
const G = 6.4, WIND = [3.6, 1.4] as const;
/** The land below. */
export const tableHigh = (x: number, y: number): number => core.ask(c => c.high(x, y));
export const tableTone = (x: number, y: number, z: number, gx: number, gy: number, fine: number): V3 => core.ask(c => { c.tone(x, y, z, gx, gy, fine); return [...new Float32Array(c.memory.buffer, c.at(), 3)] as unknown as V3; });
