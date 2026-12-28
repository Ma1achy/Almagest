import { failed, succeeded, type Result } from '../../../../core/result';
// source: JPEG 2000 CDF 9/7 lifting
const LIFT = [-1.586134342, -.05298011854, .8829110762, .4435068522] as const, LONG = 1.149604398, LEVELS = 5;
function lift(a: Float32Array, n: number, step: number, lines: number, next: number, first: number, c: number): void {
  for (let k = first; k < n; k += 2) { const o = k * step, x = (k ? k - 1 : k + 1) * step - o, y = (k + 1 < n ? k + 1 : k - 1) * step - o; for (let l = 0, i = o; l < lines; l++, i += next) a[i]! += c * (a[i + x]! + a[i + y]!); }
}
function turn(a: Float32Array, n: number, step: number, lines: number, next: number, back: boolean, t: Float32Array): void {
  if (n < 2) return; const half = n + 1 >> 1;
  if (!back) LIFT.forEach((c, i) => lift(a, n, step, lines, next, 1 - i % 2, c));
  for (let l = 0; l < lines; l++) {
    const o = l * next;
    for (let k = 0; k < n; k++) t[k] = a[o + k * step]!;
    if (back) for (let k = 0; k < n; k++) a[o + k * step] = k & 1 ? t[half + (k >> 1)]! * LONG : t[k >> 1]! / LONG;
    else for (let k = 0; k < n; k++) a[o + (k & 1 ? half + (k >> 1) : k >> 1) * step] = k & 1 ? t[k]! / LONG : t[k]! * LONG;
  }
  if (back) for (let i = 3; i >= 0; i--) lift(a, n, step, lines, next, 1 - i % 2, -LIFT[i]!);
}
const sizes = (w: number, h: number) => Array.from({ length: LEVELS + 1 }, (_, l) => [Math.ceil(w / 2 ** l), Math.ceil(h / 2 ** l)] as const);
function each(w: number, h: number, f: (i: number) => void): void {
  const s = sizes(w, h), box = (x0: number, x1: number, y0: number, y1: number) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) f(y * w + x); };
  box(0, s[LEVELS]![0], 0, s[LEVELS]![1]);
  for (let l = LEVELS; l > 0; l--) { const [a, b] = s[l]!, [c, d] = s[l - 1]!; box(a, c, 0, b); box(0, a, b, d); box(a, c, b, d); }
}
export interface WaveFault { kind: 'wave'; index: number; value: number; step: number; message: string }
export function waves(x: Float32Array, w: number, h: number, step: number): Result<Uint8Array, WaveFault> {
  let fault: WaveFault | undefined;
  const a = x.slice(), t = new Float32Array(Math.max(w, h)), s = sizes(w, h), out = new Uint8Array(w * h), more: number[] = []; let o = 0;
  for (let l = 0; l < LEVELS; l++) { const [m, n] = s[l]!; turn(a, n, w, m, 1, false, t); turn(a, m, 1, n, w, false, t); }
  each(w, h, i => {
    if (fault) return;
    const v = a[i]!, q = Math.floor(Math.abs(v) / step + .42), z = v < 0 && q ? 2 * q - 1 : 2 * q;
    if (!(z >= 0 && z <= 65535)) {
      fault = { kind: 'wave', index: i, value: v, step, message: `A wave at ${i} is too high to write` };
      return;
    }
    out[o++] = Math.min(z, 255);
    if (z >= 255) more.push(z & 255, z >> 8);
  });
  if (fault) return failed(fault);
  const all = new Uint8Array(out.length + more.length); all.set(out); all.set(more, out.length); return succeeded(all);
}
export function unwaved(d: Uint8Array, from: number, w: number, h: number, step: number): { plane: Float32Array; used: number } {
  const a = new Float32Array(w * h), t = new Float32Array(Math.max(w, h)), s = sizes(w, h); let o = from, e = from + w * h;
  each(w, h, i => { let z = d[o++]!; if (z === 255) { z = d[e]! | d[e + 1]! << 8; e += 2; } a[i] = (z & 1 ? -(z + 1 >> 1) : z >> 1) * step; });
  for (let l = LEVELS - 1; l >= 0; l--) { const [m, n] = s[l]!; turn(a, m, 1, n, w, true, t); turn(a, n, w, m, 1, true, t); }
  return { plane: a, used: e - from };
}
