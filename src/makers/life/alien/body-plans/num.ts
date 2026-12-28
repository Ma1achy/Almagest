// source: cloud/studio-life d31d98f8d worlds/num.ts
export const PI = 3.141592653589793;
export { atan, cos, exp, log as naturalLog, positivePower as pow, sin } from '../../../../core/math/det';
export function hash(t: string): number { let h = 2166136261; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return (h ^ (h >>> 15)) >>> 0; }
export function draw(seed: number, k: number): number { let h = Math.imul(seed ^ Math.imul(k + 1, 0x9e3779b1), 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; h = Math.imul(h, 0x27d4eb2f); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; }
export const clamp = (v: number, a: number, b: number): number => v < a ? a : v > b ? b : v;
export function fig(x: number, n = 3): number { return x === 0 || !Number.isFinite(x) ? x : Number(x.toPrecision(n)); }
