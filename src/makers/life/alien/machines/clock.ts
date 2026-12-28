import { unitOr } from '../../../../core/math/vec';
export { len } from '../../../../core/math/vec';
// source: cloud/alien-technology 94dbad229 alien-technology/clock.ts
export const TAU = 6.283185307179586, RAD = TAU / 360;
import { atan2, cos, positivePower as pow, sin } from '../../../../core/math/det';
export { atan2, cos, pow, sin };
export { exp, log as naturalLog } from '../../../../core/math/det';
export const square = (x: number): number => x * x;
export const unit = (a: [number, number, number]) => unitOr(a, [0, 0, 0]);
export function hash(seed: number, k: number): number { let h = Math.imul(seed ^ Math.imul(k, 0x9e3779b1), 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
export interface Move { wave: 'spin' | 'sway' | 'tip' | 'beat' | 'step' | 'stream' | 'crank' | 'fall'; per: number; phase?: number; turn?: [number, number, number]; deg?: number; slide?: [number, number, number]; quick?: number; steps?: number; crank?: { r: number; l: number; arm: number; dx: number; dz: number; from?: number }; slow?: number; lag?: number }
const wrapDeg = (d: number): number => d - 360 * Math.floor((d + 180) / 360);
const ease = (t: number): number => { const x = t < 0 ? 0 : t > 1 ? 1 : t; return x * x * (3 - 2 * x); };
export function wave(m: Move, t: number, copy = 0): number { const u = t / (m.per * (m.slow ? pow(m.slow, copy) : 1)) + (m.phase ?? 0) - (m.lag ?? 0) * copy, f = u - Math.floor(u), q = m.quick ?? 0.2; switch (m.wave) { case 'spin': return u; case 'crank': { const c = m.crank!, th = TAU * (u + (c.from ?? 0)), px = c.r * cos(th) - c.dx, pz = c.r * sin(th) - c.dz, d2 = px * px + pz * pz, d = Math.sqrt(d2), k = (c.arm * c.arm + d2 - c.l * c.l) / (2 * c.arm * d), g = atan2(pz, px), h = atan2(Math.sqrt(Math.max(0, 1 - k * k)), k); return (px < 0 ? wrapDeg((g - h) / RAD - 180) : (g + h) / RAD); } case 'fall': return f * f; case 'sway': return sin(TAU * u); case 'stream': return 0.62 * sin(TAU * u) + 0.27 * sin(TAU * u * 2.37 + 1.1) + 0.11 * sin(TAU * u * 5.13 + 2.3); case 'tip': return f < 1 - q ? 0.06 * ease(f / (1 - q)) : (f - 1 + q) / q < 0.4 ? 0.06 + 0.94 * square((f - 1 + q) / q / 0.4) : 1 - ease(((f - 1 + q) / q - 0.4) / 0.6); case 'beat': return f < 1 - q ? ease(f / (1 - q)) : 1 - square((f - 1 + q) / q); case 'step': { const n = m.steps ?? 6, s = u * n, i = Math.floor(s); return (i + ease((s - i) / 0.3)) / n; } } }
