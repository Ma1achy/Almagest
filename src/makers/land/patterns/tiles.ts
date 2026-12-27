import { mix } from './lib.ts';
export interface Site { x: number; y: number; z: number;   slope: number; gx: number; gy: number;   /** length of the ground's normal, sqrt(1 + slope^2) */ k: number; fp: number;   at: number; z0: number; cut: number;   solid: boolean;   up: number;   nx: number; ny: number; nz: number;
    hollow(R: number): number;   rise(R: number): number }
export interface Out { h: number; r: number; g: number; b: number;   /** roughness of the face, GGX alpha */ a: number; f0: number;   wet: number;   soft: number;   open: number;   lost: number;   /** 1: r, g, b are the reflectance of a bare metal facing the light */ metal: number;   /** metres of ice, salt or leaf between this face and daylight behind it; 0: opaque */ day: number }
export const tint = (S: Out, c: readonly number[], m = 1): void => { S.r = c[0]! * m; S.g = c[1]! * m; S.b = c[2]! * m; };
export const over = (S: Out, c: readonly number[], t: number, m = 1): void => { S.r = mix(S.r, c[0]! * m, t); S.g = mix(S.g, c[1]! * m, t); S.b = mix(S.b, c[2]! * m, t); };
export const stain = (S: Out, k: readonly number[], t: number): void => { if (t <= 0) return; S.r *= Math.exp(-t * k[0]!); S.g *= Math.exp(-t * k[1]!); S.b *= Math.exp(-t * k[2]!); };
export interface Shape {   /** highest point of bodies that stand on the ground near a place, m: rays above it need not ask for them */ roof?(x: number, y: number): number;   steep?: number; base(x: number, y: number, fp: number): number; matter(q: Site, s: Out): void }
export const blank = (): Out => ({ h: 0, r: 0.2, g: 0.2, b: 0.2, a: 1, f0: 0.04, wet: 0, soft: 0, open: 1, lost: 0, metal: 0, day: 0 });
export const reset = (s: Out): Out => { s.h = 0; s.a = 1; s.f0 = 0.04; s.wet = 0; s.soft = 0; s.open = 1; s.lost = 0; s.metal = 0; s.day = 0; return s; };
