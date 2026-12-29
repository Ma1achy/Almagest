/**
 * Life with no ground under it (cloud/cloud-life): a kind is a record of cells, ribs, films and cords (kinds.ts); maker.ts makes of it, a seed and a moment the text that the shared body builder grows, and herd.ts says
 * where all of a herd are at any time. Old text, but for where it imports from. Here they become bodies for the engine.
 */
import { castCore } from '../cast/cast';
import { Mesh, Scene, type V3 } from '../plans/kit';
import { KINDS } from './kinds.ts';
import { graft, pose, record, relative, skinNumbers } from './maker.ts';

/** `wind`: way it pulls what hangs, degrees, and how far a link; `fold`: 1 closed for a dive; `graft`: a part lent by another kind: whose, which, on what, where, size. */
export interface Aloft { kind: string; seed?: number; t?: number; wind?: [number, number]; fold?: number; gust?: number; graft?: [string, string, string, number, number]; glow?: number }
const kindOf = (a: Aloft) => { const k = KINDS[a.kind]; if (!k) throw new Error(`No kind '${a.kind}' of the air`); return relative(a.graft ? graft(k, KINDS[a.graft[0]]!, a.graft[1], a.graft[2], a.graft[3], a.graft[4]) : k, a.seed ?? 0); };
/** Metres that a metre of its record stands for. */
export const aloftSize = (a: Aloft): number => kindOf(a).size;
/** Their light is known at eight wavelengths; the three colours of the makers' bands lie between them: um 0.61, 0.55, 0.465. */
const three = (v: readonly number[], o: number): V3 => [0.75 * v[o + 5]! + 0.25 * v[o + 6]!, 0.25 * v[o + 3]! + 0.75 * v[o + 4]!, 0.375 * v[o + 1]! + 0.625 * v[o + 2]!];
/** Watts for each square metre, steradian and micrometre in one of the old tracer's units of light: the Sun's 1870 on a card are 19.6 of them. */
const WATTS = 95;
/** Numbers of a skin as `bh_aloft` reads them: two rows of the pool's materials. */
function rows(s: readonly number[], glow: number): [number[], number[]] {
  const g = three(s, 35).map(v => v * glow / WATTS);
  return [[60, s[0]!, ...three(s, 1), ...three(s, 9), s[17]!, s[18]!, s[19]!, s[20]!, s[21]!, s[22]!, s[23]!, s[24]!, s[25]!, s[26]!, s[27]!, s[28]!], [s[29]!, s[30]!, s[31]!, s[32]!, s[33]!, s[34]!, ...g, s[43]!, s[44]!, ...new Array<number>(9).fill(0)]];
}
/** A body as it is at its moment, in metres. `fine`: its cells, over the makers' own. */
export function aloft(a: Aloft, fine: number): Scene {
  const k = kindOf(a), seed = a.seed ?? 0, p = pose(k, a.t ?? 0, seed, a.wind, a.fold, a.gust), names = Object.keys(k.skins), ask = new TextEncoder().encode([`${fine} ${seed + 1}`, record(k), p.pose, p.puff, names.join(' ')].join('\u0001'));
  const w = castCore.ask(c => { const to = c.room(ask.length); new Uint8Array(c.memory.buffer, to, ask.length).set(ask); const n = c.aloft(ask.length); return new Uint32Array(c.memory.buffer, c.at(), n).slice(); }), f = new Float32Array(w.buffer), nv = w[0]!, nt = w[1]!, S = new Scene(), M = new Mesh(), z = k.size;
  Object.values(k.skins).forEach(s => { const [x, y] = rows(skinNumbers(s, seed), a.glow ?? 1); S.mat.push({ kind: 60, refl: three(skinNumbers(s, seed), 1), raw: x }, { kind: 60, refl: [0, 0, 0], raw: y }); });
  M.rest = new Float32Array(3 * nv); M.aux = new Uint8Array(16 * nv); const at = 2 + 6 * nv, tri = at + 6 * nv, of = tri + 3 * nt;
  for (let i = 0; i < nv; i++) { const q = at + 6 * i, o = 2 + 3 * i, n = 2 + 3 * (nv + i); M.vert([z * f[o]!, z * f[o + 1]!, z * f[o + 2]!], [f[n]!, f[n + 1]!, f[n + 2]!], f[q + 3]!, f[q + 4]!, [1, 1, 1], 1); for (let c = 0; c < 3; c++) M.rest[3 * i + c] = z * f[q + c]!; M.aux[16 * i] = Math.round(255 * Math.min(1, Math.max(0, f[q + 5]!))); }
  // How slack a cell or a film is goes with its corners: no corner belongs to two of them.
  for (let i = 0; i < nt; i++) { const t = [0, 1, 2].map(c => w[tri + 3 * i + c]!) as [number, number, number], slack = Math.round(255 * Math.min(1, Math.max(0, f[of + 2 * i + 1]!))); for (const v of t) M.aux[16 * v + 1] = slack; M.tri(...t, 2 * w[of + 2 * i]!); }
  S.add(M); return S;
}
