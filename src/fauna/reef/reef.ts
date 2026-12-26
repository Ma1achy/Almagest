/** Swimmers of the reef (cloud/reef-life, swim.ts whole: nineteen fish, jelly, ray, turtle, great whale): bodies for the engine. Nose toward +x, lengths 1 but for `reefSize`. */
import { Scene as Old, type Mesh as OldMesh } from '../../alien/old/living-ground/kit.ts';
import { Mesh, Scene, type V3 } from '../plans/kit';
import { PIG, BASE, type Spec, type Stuff, table } from './stuff.ts';
import { FISH, fish, jelly, ray, turtle, whale } from './swim.ts';

/** `kind`: a fish by name, or jelly, ray, turtle, whale. `phase`: of its beat, 0 to 1; `turn`: how it bends into a turn. */
export interface Swims { kind: string; seed?: number; phase?: number; turn?: number }
/** Its length, m; of a ray its width, of a turtle its shell's. The last four: by eye. */
export const reefSize = (kind: string): number => FISH[kind]?.size ?? ({ jelly: 0.3, ray: 2.4, turtle: 0.8, whale: 13 } as Record<string, number>)[kind]!;
export const REEF = [...Object.keys(FISH), 'jelly', 'ray', 'turtle', 'whale'];
/** Sixteen bands from 400 nm, 20 nm each, at the makers' three colours: 610, 550 and 465 nm. */
const three = (s: Spec): V3 => [610, 550, 465].map(l => { const x = (l - 400) / 20, i = Math.floor(x), f = x - i; return s[i]! * (1 - f) + s[i + 1]! * f; }) as unknown as V3;
/** Numbers of a stuff as `bh_swims` reads them. */
const row = (s: Stuff): number[] => [61, ...three(s.base ?? BASE.tissue), ...three(s.p1 ?? PIG.none), ...three(s.p2 ?? PIG.none), s.thin ?? 0, s.mirror ?? 0, s.rough ?? 0.8, s.f0 ?? 0.001, s.bump ?? 0.15, s.fine ?? 300, s.skin ?? 0, 0, 0, 0];
/** Amounts of pigment travel in a corner's colour, over this. */
const AMOUNT = 2;
export function swims(a: Swims, level: number): Scene {
  const old = new Old(), seed = a.seed ?? 1, phase = a.phase ?? 0, fine = 3 - level, f = FISH[a.kind], one: Record<string, () => OldMesh> = { jelly: () => jelly(old, seed, phase, 0, fine), ray: () => ray(old, phase, true, fine), turtle: () => turtle(old, phase, fine), whale: () => whale(old, phase) };
  const M = f ? fish(old, f, seed, phase, fine, a.turn ?? 0) : (one[a.kind]!()), S = new Scene(), N = new Mesh(); S.mat = table(old).map(x => ({ kind: 61, refl: three(x.s.base ?? BASE.tissue), raw: row(x.s) }));
  const of = old.mat.map(m => m.nv ?? 0);
  for (let i = 0; i < M.nv; i++) N.vert([M.p.a[3 * i]!, M.p.a[3 * i + 1]!, M.p.a[3 * i + 2]!], [M.q.a[3 * i]!, M.q.a[3 * i + 1]!, M.q.a[3 * i + 2]!], M.t.a[3 * i]!, M.t.a[3 * i + 1]!, [M.c.a[3 * i]! / AMOUNT, M.c.a[3 * i + 1]! / AMOUNT, M.c.a[3 * i + 2]! / AMOUNT], M.t.a[3 * i + 2] ?? 1);
  for (let i = 0; i < M.nt; i++) N.tri(M.f.a[3 * i]!, M.f.a[3 * i + 1]!, M.f.a[3 * i + 2]!, of[M.m[i]!]!);
  S.add(N); return S;
}
