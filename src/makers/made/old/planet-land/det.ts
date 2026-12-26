// @ts-nocheck
// The old makers' own text (cloud/buildings 18d744f11, photoreal/tools/objects/planet-land/det.ts): only where it imports from is changed, and what it asked of files. Do not edit; ask it from outside.
// Powers, logs and waves from + - * / and sqrt only. IEEE fixes those five, but leaves Math.pow, exp and sin
// free to differ between engines, so nothing that decides where a river runs may use them.
const f64 = new Float64Array(1), u32 = new Uint32Array(f64.buffer);
/** log2, relative error under 1e-10. x > 0 and normal. */
export function dlog2(x: number): number {
  f64[0] = x; let e = ((u32[1]! >>> 20) & 2047) - 1023; u32[1] = (u32[1]! & 0xfffff) | 0x3ff00000; let m = f64[0]!;
  if (m > 1.4142135623730951) { m *= 0.5; e++; }
  const t = (m - 1) / (m + 1), q = t * t;
  return e + t * 2.8853900817779268 * (1 + q * (1 / 3 + q * (1 / 5 + q * (1 / 7 + q * (1 / 9 + q * (1 / 11 + q * (1 / 13 + q / 15)))))));
}
export function dexp2(x: number): number {
  if (x < -1000) return 0; if (x > 1000) return Infinity;
  const i = Math.floor(x + 0.5), y = (x - i) * 0.6931471805599453;
  let s = 1 + y * (1 + y / 2 * (1 + y / 3 * (1 + y / 4 * (1 + y / 5 * (1 + y / 6 * (1 + y / 7 * (1 + y / 8 * (1 + y / 9))))))));
  u32[0] = 0; u32[1] = (i + 1023) << 20; s *= f64[0]!; return s;
}
export const dpow = (x: number, p: number) => (x <= 0 ? 0 : dexp2(p * dlog2(x)));
export const dexp = (x: number) => dexp2(x * 1.4426950408889634);
/** sin(2 pi x), error under 1e-9. */
export function dsin1(x: number): number {
  let t = x - Math.floor(x + 0.5); if (t > 0.25) t = 0.5 - t; else if (t < -0.25) t = -0.5 - t;
  const y = t * 6.283185307179586, q = y * y;
  return y * (1 - q / 6 * (1 - q / 20 * (1 - q / 42 * (1 - q / 72 * (1 - q / 110 * (1 - q / 156))))));
}
