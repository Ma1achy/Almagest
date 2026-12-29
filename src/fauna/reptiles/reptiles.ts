/**
 * Reptiles, amphibians and four imagined kinds built by the same rules (cloud/reptiles 0992e17d3): bodies from records, scales laid row by row, pigments under horn, eyes with an iris. Their makers run inside the core of the casts
 * (`crawls`, src/fauna/cast/core/reptiles); here each animal in each of its poses is a laid shape, its light worked out corner by corner as their tracer had it.
 */
import type { LaidCopy, LaidMaterial, LaidMesh, LaidScene, V3 } from '../../craft/laid/scene';
import type { Laid } from '../../craft/laid/kind';
import { matsOf } from '../../craft/laid/mesh';
import { packOld } from '../../craft/laid/dress';
import { castCore } from '../cast/cast';
import sizes from './sizes.json';

/** How many poses each has, and how fine its skin is cut, mm: the makers cut it to a pixel of their picture. */
export const REPTILES = {
  lizard: { poses: 8, cutMm: 0.2 }, snake: { poses: 8, cutMm: 0.25 }, frog: { poses: 8, cutMm: 0.12 }, chameleon: { poses: 1, cutMm: 0.25 }, tortoise: { poses: 1, cutMm: 0.4 }, turtle: { poses: 1, cutMm: 1.2 }, crocodile: { poses: 1, cutMm: 3 }, diplodocus: { poses: 1, cutMm: 20 },
  'glass-sail': { poses: 1, cutMm: 0.3 }, streamer: { poses: 1, cutMm: 0.3 }, cistern: { poses: 1, cutMm: 0.5 }, 'tripod-newt': { poses: 1, cutMm: 0.2 },
} as const;
export type Reptile = keyof typeof REPTILES;
/** What each pose is (reptiles.md, 5). */
export const POSES: Partial<Record<Reptile, readonly string[]>> = {
  lizard: ['basking', 'pressed flat', 'on the lookout', 'walking', 'feet off hot stone', 'looking back', 'stalking', 'asleep'], snake: ['coiled', 'coiled otherwise', 'in loose bends', 'gliding', 'neck raised', 'drawn up in sham', 'stretched', 'shamming dead'],
  frog: ['watching', 'pressed low', 'looking aside', 'creeping', 'hanging in water', 'kicking', 'leaping', 'coming down'],
};
export interface Crawler { reptile: Reptile; pose?: number }

/** Roughnesses a corner's triangle may take; the same again for skin that lets light through. */
const ROUGH = [0.05, 0.2, 0.34, 0.46, 0.58, 0.72, 0.9] as const, THIN = 0.12;
const materials: LaidMaterial[] = [false, true].flatMap(thin => ROUGH.map((rough): LaidMaterial => ({ kind: 4, refl: [1, 1, 1], rough, f0: 0.045, ...thin && { tran: [0.6, 0.6, 0.6] } })));
/** Kinds of surface by their numbers in the core: ground, leaves and water are the engine's. */
const OWN = [0, 1, 2, 7, 8];
export function crawlerScene({ reptile, pose = 0 }: Crawler, cutMm: number = REPTILES[reptile].cutMm): LaidScene {
  let big = false;
  const ask = new TextEncoder().encode(`${reptile} act=${pose} dx=${cutMm}`), w = castCore.ask(c => { const to = c.room(ask.length); new Uint8Array(c.memory.buffer, to >>> 0, ask.length).set(ask); const n = c.crawls(ask.length); big = c.memory.buffer.byteLength > 5e8; return new Uint32Array(c.memory.buffer, c.at() >>> 0, n).slice(); }), f = new Float32Array(w.buffer), meshes: LaidMesh[] = [], copies: LaidCopy[] = [];
  // A skin this fine takes over a gigabyte while it grows, and a core never gives any back.
  if (big) castCore.drop();
  let i = 1;
  for (let k = 0; k < w[0]!; k++) {
    const kind = w[i]!, times = w[i + 4]!, np = w[i + 5]!, nt = w[i + 6]!; i += 7; const put = i; i += 15 * times; if (!times) continue; const at = i, tri = at + 13 * np; i = tri + 3 * nt; if (!OWN.includes(kind)) continue;
    const p = new Float32Array(3 * np), n = new Float32Array(3 * np), t = new Float32Array(3 * np), c = new Float32Array(3 * np), m = new Uint16Array(nt);
    for (let v = 0; v < np; v++) { const o = at + 13 * v; for (let a = 0; a < 3; a++) { p[3 * v + a] = f[o + a]!; n[3 * v + a] = f[o + 3 + a]!; c[3 * v + a] = f[o + 6 + a]!; } t[3 * v + 2] = 1; }
    for (let q = 0; q < nt; q++) { let rough = 0, thin = 0; for (let a = 0; a < 3; a++) { const o = at + 13 * w[tri + 3 * q + a]!; rough += f[o + 12]! / 3; thin += (f[o + 9]! + f[o + 10]! + f[o + 11]!) / Math.max(f[o + 6]! + f[o + 7]! + f[o + 8]!, 1e-3) / 3; } let r = 0; ROUGH.forEach((x, a) => { if (Math.abs(x - rough) < Math.abs(ROUGH[r]! - rough)) r = a; }); m[q] = r + (thin > THIN ? ROUGH.length : 0); }
    const mesh = meshes.push({ corners: np, triangles: nt, p, n, t, c, f: w.subarray(tri, tri + 3 * nt), m }) - 1;
    for (let q = 0; q < times; q++) copies.push({ mesh, m: Array.from(f.subarray(put + 15 * q, put + 15 * q + 12)), tint: [f[put + 15 * q + 12]!, f[put + 15 * q + 13]!, f[put + 15 * q + 14]!] });
  }
  return { meshes, materials, copies };
}
/** Of each animal in each pose: its middle and half its sides, m; its materials, the commonest first; its triangles. Made by tools/fauna/reptiles.ts. */
export type Measured = readonly [mid: V3, half: V3, mats: readonly number[], triangles: number];
export const crawlerKey = ({ reptile, pose = 0 }: Crawler): string => `${reptile} ${pose}`;
export const measuredOf = (a: Crawler): Measured | undefined => (sizes as unknown as Record<string, Measured>)[crawlerKey(a)];
export function measure(s: LaidScene): Measured {
  const lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9], all = [...s.copies]; for (const { mesh, m } of all) { const M = s.meshes[mesh]!; for (let i = 0; i < 3 * M.corners; i += 3) for (let k = 0; k < 3; k++) { const v = m[4 * k]! * M.p[i]! + m[4 * k + 1]! * M.p[i + 1]! + m[4 * k + 2]! * M.p[i + 2]! + m[4 * k + 3]!; lo[k] = Math.min(lo[k]!, v); hi[k] = Math.max(hi[k]!, v); } }
  const used = all.map(c => s.meshes[c.mesh]!); return [lo.map((v, k) => (v + hi[k]!) / 2) as unknown as V3, lo.map((v, k) => (hi[k]! - v) / 2) as unknown as V3, matsOf(used), used.reduce((q, M) => q + M.triangles, 0)];
}
/** One of them where it lay before its makers' eye. */
export function crawlerLaid(a: Crawler): Laid {
  const s = measuredOf(a); if (!s) throw new Error(`The size of '${crawlerKey(a)}' is not known: tools/fauna/reptiles.ts`);
  return { shape: { of: { ask: a, parts: 'all' }, mid: s[0], half: s[1], mats: s[2].flatMap(i => packOld(materials[i]!)) }, copies: [{ m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], tint: [1, 1, 1] }] };
}
let last: { key: string; s: LaidScene } | undefined;
export const crawlerMaker = { version: `reptiles-1-${castCore.version}`, scene: (a: Crawler): LaidScene => { const key = crawlerKey(a); if (last?.key !== key) last = { key, s: crawlerScene(a) }; return last.s; } };
