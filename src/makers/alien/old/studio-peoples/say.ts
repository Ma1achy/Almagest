// @ts-nocheck
// The old makers' own text (cloud/studio-peoples 5d73eeda0, photoreal/tools/objects/studio-peoples/say.ts): only where it imports from is changed, and what a line of its own says. Do not edit; ask it from outside.
// Numbers in a record: a plain number, a range [low, high] drawn from the seed, or a short sum in words such as "2 * h + sin(360 * t)". Angles in degrees. Only + - * / and square root are used, so every machine gets the same bits.
export type Num = number | string | [Num, Num];
export type Vars = Record<string, number>;
const RAD = 0.017453292519943295;
/** Sine of an angle in degrees, by a series after folding to -90..90. */
export function sind(a: number): number { let x = a - 360 * Math.floor(a / 360); if (x > 270) x -= 360; else if (x > 90) x = 180 - x; const r = x * RAD, q = r * r; return r * (1 - q / 6 * (1 - q / 20 * (1 - q / 42 * (1 - q / 72 * (1 - q / 110 * (1 - q / 156 * (1 - q / 210))))))); }
export const cosd = (a: number): number => sind(a + 90);
/** 0..1 from whole numbers. */
export function chance(...k: number[]): number { let h = 0x9e3779b9; for (const v of k) { h = Math.imul(h ^ (v | 0), 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; } return (h >>> 0) / 4294967296; }
export const word = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h | 0; };
/** Chance as a stream that belongs to one thing. */
export class Lot { k = 0; s: number; constructor(s: number) { this.s = s; } u(): number { return chance(this.s, ++this.k); } }
const FN: Record<string, (...a: number[]) => number> = { sin: sind, cos: cosd, sqrt: Math.sqrt, abs: Math.abs, min: Math.min, max: Math.max, floor: Math.floor, mix: (a, b, t) => a + (b - a) * t, step: (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, mod: (a, b) => a - b * Math.floor(a / b), pow4: a => a * a * a * a, if: (c, a, b) => c > 0 ? a : b };
/** Reads one sum. `r(k)` is a chance fixed for this thing and k. */
export function sum(text: string, v: Vars, seed: number): number {
  const T = text.match(/[\d.]+(?:e-?\d+)?|[A-Za-z_]\w*|[-+*/(),]/g) ?? []; let i = 0;
  const atom = (): number => { const t = T[i++]; if (t === undefined) throw new Error('sum ends early: ' + text); if (t === '-') return -atom(); if (t === '(') { const x = add(); if (T[i++] !== ')') throw new Error('no ) in ' + text); return x; } if (/^[\d.]/.test(t)) return +t; if (T[i] === '(') { i++; const a = [add()]; while (T[i] === ',') { i++; a.push(add()); } if (T[i++] !== ')') throw new Error('no ) in ' + text); if (t === 'r') return chance(seed, Math.round(a[0]! * 16), 7); const f = FN[t]; if (!f) throw new Error(`no ${t}() in ${text}`); return f(...a); } if (!(t in v)) throw new Error(`no ${t} in ${text}`); return v[t]!; };
  const mul = (): number => { let x = atom(); while (T[i] === '*' || T[i] === '/') x = T[i++] === '*' ? x * atom() : x / atom(); return x; }, add = (): number => { let x = mul(); while (T[i] === '+' || T[i] === '-') x = T[i++] === '+' ? x + mul() : x - mul(); return x; };
  const x = add(); if (i < T.length) throw new Error('left over in ' + text); return x; }
/** The value of a number in a record. */
export const val = (n: Num | undefined, or: number, v: Vars, L: Lot): number => n === undefined ? or : typeof n === 'number' ? n : typeof n === 'string' ? sum(n, v, L.s) : (() => { const a = val(n[0], 0, v, L), b = val(n[1], 0, v, L); return a + (b - a) * L.u(); })();
