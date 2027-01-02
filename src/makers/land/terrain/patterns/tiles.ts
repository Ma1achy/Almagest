import { mix } from './lib.ts';
import { wetter } from './light.ts';
import { MOST_SOILS, type Exposed } from './exposed.ts';
export interface Site { x: number; y: number; z: number;   slope: number; gx: number; gy: number;    k: number; fp: number;   at: number; z0: number; cut: number;   solid: boolean;   up: number;   nx: number; ny: number; nz: number;
    observe?: { form(id: string, why: string): void; depth(thickM: number): void };
    hollow(R: number): number;   rise(R: number): number }
export interface Out { h: number; r: number; g: number; b: number;    a: number; f0: number;   wet: number;   soft: number;   open: number;   lost: number;    metal: number;    day: number; readonly part: Float64Array }
let soils: Exposed | undefined;
export function exposing<T>(of: Exposed | undefined, make: () => T): T {
  const before = soils;
  soils = of;
  const made = make();
  soils = before;
  return made;
}
export function cover(part: Float64Array, colour: readonly number[], share: number): void {
  if (!soils) return;
  const over = soils.shares(colour);
  for (let i = 0; i < MOST_SOILS; i++) part[i] = mix(part[i]!, over[i]!, share);
}
export const tint = (S: Out, c: readonly number[], m = 1): void => { S.r = c[0]! * m; S.g = c[1]! * m; S.b = c[2]! * m; cover(S.part, c, 1); };
export const over = (S: Out, c: readonly number[], t: number, m = 1): void => { S.r = mix(S.r, c[0]! * m, t); S.g = mix(S.g, c[1]! * m, t); S.b = mix(S.b, c[2]! * m, t); cover(S.part, c, t); };
export function overAll(S: Out, colours: readonly (readonly number[])[], weights: ArrayLike<number>, t: number, m = 1): void {
  const sent = [0, 0, 0], part = new Float64Array(MOST_SOILS);
  colours.forEach((colour, i) => {
    const weight = weights[i]!, shares = soils?.shares(colour);
    for (let q = 0; q < 3; q++) sent[q]! += weight * colour[q]!;
    if (shares) for (let k = 0; k < MOST_SOILS; k++) part[k]! += weight * shares[k]!;
  });
  S.r = mix(S.r, sent[0]! * m, t); S.g = mix(S.g, sent[1]! * m, t); S.b = mix(S.b, sent[2]! * m, t);
  for (let k = 0; k < MOST_SOILS; k++) S.part[k] = mix(S.part[k]!, part[k]!, t);
}
export interface Film { readonly loss: readonly number[]; readonly of: readonly number[] }
export function stain(S: Out, { loss, of }: Film, t: number): void {
  if (t <= 0) return;
  // source: ESTIMATE, a film that takes the share 1 - exp(-t loss) of the light covers as much of the ground, averaged over the three bands
  cover(S.part, of, 1 - Math.exp(-t * (loss[0]! + loss[1]! + loss[2]!) / 3));
  S.r *= Math.exp(-t * loss[0]!); S.g *= Math.exp(-t * loss[1]!); S.b *= Math.exp(-t * loss[2]!);
}
export const wetted = (dry: number, wet: number): number => mix(dry, wetter(dry), wet);
export interface Shape {    roof?(x: number, y: number): number;   steep?: number; base(x: number, y: number, fp: number): number; matter(q: Site, s: Out, heightOnly?: boolean): void }
export const blank = (): Out => ({ h: 0, r: 0.2, g: 0.2, b: 0.2, a: 1, f0: 0.04, wet: 0, soft: 0, open: 1, lost: 0, metal: 0, day: 0, part: new Float64Array(MOST_SOILS) });
export const reset = (s: Out): Out => { s.h = 0; s.a = 1; s.f0 = 0.04; s.wet = 0; s.soft = 0; s.open = 1; s.lost = 0; s.metal = 0; s.day = 0; s.part.fill(0); return s; };
