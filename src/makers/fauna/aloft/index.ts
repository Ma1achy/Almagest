import { madeRecord } from '../../../core/maker-request';
import { broken, failed, succeeded, type Result } from '../../../core/result';
// source: cloud/cloud-life
import { FPS, castCore, filmed, type Grown } from '../cast/index';
import { Mesh, Scene, type Vector3 } from '../plans/kit';
import { KINDS } from './kinds.ts';
import { CLIPS, wayInClip } from './picture';
import { graft, pose, record, relative, skinNumbers } from './maker.ts';

/** `wind`: way it pulls what hangs, degrees, and how far a link; `fold`: 1 closed for a dive; `graft`: a part lent by another kind: whose, which, on what, where, size. */
export interface Aloft { kind: string; seed?: number; t?: number; wind?: [number, number]; fold?: number; gust?: number; graft?: [string, string, string, number, number]; glow?: number;   film?: { clip: string; n?: number } }
const momentsS = (a: Aloft): number[] => Array.from({ length: Math.round(CLIPS[a.film!.clip]!.secs * FPS) }, (_, i) => i / FPS);
export const filmSecs = (a: Aloft): number => a.film ? CLIPS[a.film.clip]!.secs : 0;
export function filmRoom(a: Aloft, lo: readonly number[], hi: readonly number[]): { lo: Vector3; hi: Vector3 } {
  if (a.film!.n === undefined) return { lo: [...lo] as Vector3, hi: [...hi] as Vector3 };
  const l: Vector3 = [9e9, 9e9, 9e9], h: Vector3 = [-9e9, -9e9, -9e9];
  for (const m of wayInClip(a.film!.clip, a.film!.n!, momentsS(a).filter((_, i, w) => i % 8 === 0 || i === w.length - 1))) for (let c = 0; c < 8; c++) { const p = [0, 1, 2].map(k => (c >> k & 1 ? hi : lo)[k]!); for (let k = 0; k < 3; k++) { const v = m[4 * k]! * p[0]! + m[4 * k + 1]! * p[1]! + m[4 * k + 2]! * p[2]! + m[4 * k + 3]!; l[k] = Math.min(l[k]!, v); h[k] = Math.max(h[k]!, v); } }
  return { lo: l, hi: h };
}
export type AirFault = { kind: 'air-kind'; design: string } | { kind: 'part'; design: string; part: string };
export function airKind(a: Aloft): Result<ReturnType<typeof relative>, AirFault> {
  const k = Object.hasOwn(KINDS, a.kind) && KINDS[a.kind];
  if (!k) return failed({ kind: 'air-kind', design: a.kind });
  if (!a.graft) return succeeded(relative(k, a.seed ?? 0));
  const [design, part, on, t, scale] = a.graft;
  const donor = Object.hasOwn(KINDS, design) && KINDS[design];
  if (!donor) return failed({ kind: 'air-kind', design });
  const fitted = graft(k, donor, part, on, t, scale);
  return fitted.ok ? succeeded(relative(fitted.value, a.seed ?? 0)) : fitted;
}
function kindOf(a: Aloft) {
  const kind = airKind(a);
  return kind.ok ? kind.value : broken(`Invalid placed animal '${kind.error.design}' (${kind.error.kind})`);
}
/** Metres that a metre of its record stands for. */
export const aloftSize = (a: Aloft): number => kindOf(a).size;
const three = (v: readonly number[], o: number): Vector3 => [0.75 * v[o + 5]! + 0.25 * v[o + 6]!, 0.25 * v[o + 3]! + 0.75 * v[o + 4]!, 0.375 * v[o + 1]! + 0.625 * v[o + 2]!];
/** Watts for each square metre, steradian and micrometre in one of the old tracer's units of light: the Sun's 1870 on a card are 19.6 of them. */
const WATTS = 95;
function rows(s: readonly number[], glow: number): [number[], number[]] {
  const g = three(s, 35).map(v => v * glow / WATTS);
  return [[60, s[0]!, ...three(s, 1), ...three(s, 9), s[17]!, s[18]!, s[19]!, s[20]!, s[21]!, s[22]!, s[23]!, s[24]!, s[25]!, s[26]!, s[27]!, s[28]!], [s[29]!, s[30]!, s[31]!, s[32]!, s[33]!, s[34]!, ...g, s[43]!, s[44]!, ...new Array<number>(9).fill(0)]];
}
/** A body as it is at its moment, in metres. `fine`: its cells, over the makers' own. */
export function aloft(a: Aloft, fine: number): Scene { return aloftOn(a, fine).scene; }
export function aloftOn(a: Aloft, fine: number): Pick<Grown, 'scene' | 'film'> {
  const k = kindOf(a), seed = a.seed ?? 0, p = pose(k, a.t ?? 0, seed, a.wind, a.fold, a.gust), names = Object.keys(k.skins), moments = a.film ? momentsS(a) : [], rate = a.film ? CLIPS[a.film.clip]!.rate : 1, ask = new TextEncoder().encode([`${fine} ${seed + 1}`, record(k), p.pose, p.puff, names.join(' '), ...a.film ? [moments.map(m => { const q = pose(k, (a.t ?? 0) + m * rate, seed, a.wind, a.fold, a.gust); return `${q.pose}\u0003${q.puff}`; }).join('\u0002')] : []].join('\u0001'));
  const w = castCore.ask(c => { const to = c.room(ask.length); new Uint8Array(c.memory.buffer, to, ask.length).set(ask); const n = madeRecord(c.aloft(ask.length), 'aloft body'); return new Uint32Array(c.memory.buffer, c.at(), n).slice(); }), f = new Float32Array(w.buffer), nv = w[0]!, nt = w[1]!, S = new Scene(), M = new Mesh(), z = k.size;
  Object.values(k.skins).forEach(s => { const [x, y] = rows(skinNumbers(s, seed), a.glow ?? 1); S.mat.push({ kind: 60, refl: three(skinNumbers(s, seed), 1), raw: x }, { kind: 60, refl: [0, 0, 0], raw: y }); });
  M.rest = new Float32Array(3 * nv); M.aux = new Uint8Array(16 * nv); const at = 2 + 6 * nv, tri = at + 6 * nv, of = tri + 3 * nt;
  for (let i = 0; i < nv; i++) { const q = at + 6 * i, o = 2 + 3 * i, n = 2 + 3 * (nv + i); M.vert([z * f[o]!, z * f[o + 1]!, z * f[o + 2]!], [f[n]!, f[n + 1]!, f[n + 2]!], f[q + 3]!, f[q + 4]!, [1, 1, 1], 1); for (let c = 0; c < 3; c++) M.rest[3 * i + c] = z * f[q + c]!; M.aux[16 * i] = Math.round(255 * Math.min(1, Math.max(0, f[q + 5]!))); }
  for (let i = 0; i < nt; i++) { const t = [0, 1, 2].map(c => w[tri + 3 * i + c]!) as [number, number, number], slack = Math.round(255 * Math.min(1, Math.max(0, f[of + 2 * i + 1]!))); for (const v of t) M.aux[16 * v + 1] = slack; M.tri(...t, 2 * w[of + 2 * i]!); }
  S.add(M); if (!a.film) return { scene: S };
  const film = filmed(w, of + 2 * nt, S), way = a.film.n === undefined ? null : wayInClip(a.film.clip, a.film.n, moments), at3 = film.at;
  for (let i = 0; i < film.frames; i++) { const m = way?.[i] ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]; for (let b = 0; b < film.bones; b++) for (let q = 0; q < 4; q++) { const o = 12 * (i * film.bones + b) + 3 * q, v = [at3[o]!, at3[o + 1]!, at3[o + 2]!].map(x => q ? x : x * z); for (let c = 0; c < 3; c++) at3[o + c] = m[4 * c]! * v[0]! + m[4 * c + 1]! * v[1]! + m[4 * c + 2]! * v[2]! + (q ? 0 : m[4 * c + 3]!); } }
  return { scene: S, film };
}
