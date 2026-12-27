// exp, log, sin and cos from + - * / alone, so the web has the same bits on every
// machine: the language leaves the last bit of Math.exp and its kin to the engine.
// Relative error under 1e-14 (log: absolute), tested against Math.
const f64 = new Float64Array(1), u32 = new Uint32Array(f64.buffer);
const HI = new Uint8Array(new Uint32Array([1]).buffer)[0] ? 1 : 0, LO = 1 - HI;
const LN2_A = 0.693147180369123816490, LN2_B = 1.90821492927058770002e-10;

/** 2^k for whole k in the normal range. */
export function two(k: number) { u32[HI] = (k + 1023) << 20; u32[LO] = 0; return f64[0]!; }

export function exp(x: number) {
  if (x < -700) return 0;
  if (x > 709) return Infinity;
  const k = Math.round(x * 1.4426950408889634), r = (x - k * LN2_A) - k * LN2_B;
  let s = 1;
  for (let i = 13; i > 0; i--) s = 1 + s * r / i;
  return k > 1000 ? s * two(k - 100) * two(100) : s * two(k);
}
export function log(x: number): number {
  if (!(x > 0)) return x === 0 ? -Infinity : NaN;
  if (x < 1e-300) return log(x * 1.8014398509481984e16) - 54 * (LN2_A + LN2_B);
  f64[0] = x;
  let k = (u32[HI]! >>> 20) - 1023;
  u32[HI] = (u32[HI]! & 0xfffff) | 0x3ff00000;
  let m = f64[0]!;
  if (m > 1.4142135623730951) { m *= 0.5; k++; }
  const s = (m - 1) / (m + 1), z = s * s;
  let p = 0;
  for (let i = 21; i > 0; i -= 2) p = p * z + 1 / i;
  return k * LN2_A + (2 * s * p + k * LN2_B);
}
export const pow = (x: number, y: number): number => x === 0 ? 0 : exp(y * log(x));
export const log10 = (x: number) => log(x) * 0.4342944819032518;
export const cbrt = (x: number) => Math.sign(x) * pow(Math.abs(x), 1 / 3);
export function whole(x: number, n: number) {
  let product = 1;
  for (let i = Math.abs(n); i > 0; i--) product *= x;
  return n < 0 ? 1 / product : product;
}
export function expm1(x: number) {
  if (Math.abs(x) > 0.5) return exp(x) - 1;
  let s = 1;
  for (let i = 14; i > 1; i--) s = 1 + s * x / i;
  return s * x;
}
export function log1p(x: number) {
  if (Math.abs(x) > 0.4) return log(1 + x);
  const s = x / (2 + x), z = s * s;
  let p = 0;
  for (let i = 23; i > 0; i -= 2) p = p * z + 1 / i;
  return 2 * s * p;
}
export function sinh(x: number) {
  const e = expm1(Math.abs(x));
  return Math.sign(x) * (e + e / (1 + e)) / 2;
}
export function asinh(x: number) {
  const a = Math.abs(x), square = a * a;
  return Math.sign(x) * log1p(a + square / (1 + Math.sqrt(1 + square)));
}
/** sin and cos of a turn (1 is the full circle). */
export function turn(t: number, out: { s: number; c: number }) {
  t -= Math.floor(t);
  const q = Math.round(t * 4), x = (t - q / 4) * 6.283185307179586, z = x * x;
  let s = 0, c = 0;
  for (let i = 17; i > 0; i -= 2) { s = 1 - s * z / ((i + 1) * (i + 2)); c = 1 - c * z / (i * (i + 1)); }
  s *= x;
  switch (q & 3) { case 0: out.s = s; out.c = c; break; case 1: out.s = c; out.c = -s; break; case 2: out.s = -s; out.c = -c; break; default: out.s = -c; out.c = s; }
}
const sc = { s: 0, c: 0 };
export const sin = (x: number) => { turn(x / 6.283185307179586, sc); return sc.s; };
export const cos = (x: number) => { turn(x / 6.283185307179586, sc); return sc.c; };
