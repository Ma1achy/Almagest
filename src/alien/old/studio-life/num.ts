// The old maker's own text (cloud/studio-life d31d98f8d, photoreal/tools/objects/worlds/num.ts). Do not edit; ask it from outside.
// Sums that give the same bits on every machine: only + - * / and square root, which IEEE 754 fixes exactly. Math.exp, Math.log, Math.sin and ** are not fixed, so they are not used in this folder.
export const PI = 3.141592653589793, LN2 = 0.6931471805599453;
/** Natural logarithm, x > 0. */
export function ln(x: number): number { let k = 0; while (x > 1.4142135623730951) { x /= 2; k++; } while (x < 0.7071067811865476) { x *= 2; k--; } const y = (x - 1) / (x + 1), q = y * y; let s = 0; for (let n = 33; n >= 1; n -= 2) s = s * q + 1 / n; return 2 * y * s + k * LN2; }
export function exp(x: number): number { if (x < -745) return 0; const k = Math.round(x / LN2), r = x - k * LN2; let s = 1; for (let n = 22; n >= 1; n--) s = 1 + s * r / n; let k2 = k; while (k2 > 0) { s *= 2; k2--; } while (k2 < 0) { s /= 2; k2++; } return s; }
export const pow = (x: number, p: number): number => x <= 0 ? 0 : exp(p * ln(x));
export const log10 = (x: number): number => ln(x) / 2.302585092994046;
export function sin(x: number): number { x -= 2 * PI * Math.floor(x / (2 * PI) + 0.5); if (x > PI / 2) x = PI - x; if (x < -PI / 2) x = -PI - x; const q = x * x; let s = 1; for (let n = 21; n >= 3; n -= 2) s = 1 - s * q / (n * (n - 1)); return x * s; }
export const cos = (x: number): number => sin(x + PI / 2);
/** Angle whose tangent is x, by halving. */
export function atan(x: number): number { let k = 0; while (x > 0.1 || x < -0.1) { x = x / (1 + Math.sqrt(1 + x * x)); k++; } const q = x * x; let s = 0; for (let n = 19; n >= 1; n -= 2) s = 1 / n - q * s; s *= x; while (k-- > 0) s *= 2; return s; }
/** Whole number from a text. */
export function hash(t: string): number { let h = 2166136261; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return (h ^ (h >>> 15)) >>> 0; }
/** The k-th draw of a seed, 0..1: asked by number, never a running stream. */
export function draw(seed: number, k: number): number { let h = Math.imul(seed ^ Math.imul(k + 1, 0x9e3779b1), 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; h = Math.imul(h, 0x27d4eb2f); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; }
export const clamp = (v: number, a: number, b: number): number => v < a ? a : v > b ? b : v;
/** To n figures that count, for files. */
export function fig(x: number, n = 3): number { return x === 0 || !Number.isFinite(x) ? x : Number(x.toPrecision(n)); }
