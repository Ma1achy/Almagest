/**
 * Cold air that has pooled in the valleys of the home world, and the fog in it (cloud/one-world-2, one-world/world/src/ground.rs `pool` and march.rs `fog_ext`): the floor is the lowest ground
 * within a reach, spread smooth; fog fills up to a depth above it. Its water is the valley fog that was measured, .2 to .4 g a cubic metre: one sees some 150 m (SEARCH).
 */
import { grain } from '../cloud-land.ts';
import { sat, smooth } from '../planet-surfaces/core.ts';

export interface Pool { /** Nodes a side, and m between them, the site in the middle. */ n: number; step: number; /** m over the sea of the fog's level top. */ top: Float32Array; /** 1/m in its core. */ k: number }
/** `ground(x, y)`: m over the sea; of the square's own nodes, `step` apart. */
export function poolOf(ground: (x: number, y: number) => number, n: number, step: number, depth: number, k: number, reach: number): Pool {
  const at = (i: number) => (i + 0.5 - n / 2) * step, m = Math.max(1, Math.round(reach / step)); let h = Float32Array.from({ length: n * n }, (_, q) => Math.max(ground(at(q % n), at(Math.floor(q / n))), 0));
  const pass = (f: (a: Float32Array, o: number, s: number, lo: number, hi: number) => number) => {
    const a = new Float32Array(n * n), b = new Float32Array(n * n), lo = (i: number) => Math.max(i - m, 0), hi = (i: number) => Math.min(i + m, n - 1);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) a[j * n + i] = f(h, j * n, 1, lo(i), hi(i));
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) b[j * n + i] = f(a, i, n, lo(j), hi(j));
    h = b;
  };
  pass((a, o, s, lo, hi) => { let v = 1e9; for (let i = lo; i <= hi; i++) v = Math.min(v, a[o + i * s]!); return v; });
  for (let q = 0; q < 2; q++) pass((a, o, s, lo, hi) => { let v = 0; for (let i = lo; i <= hi; i++) v += a[o + i * s]!; return v / (hi - lo + 1); });
  // Over the sea's own level no cold air lies: there it runs out.
  for (let i = 0; i < h.length; i++) h[i]! += h[i]! < 12 ? depth * h[i]! / 12 : depth;
  return { n, step, top: h, k };
}
export function topAt(p: Pool, x: number, y: number): number {
  const g = (a: number) => Math.min(Math.max(a / p.step + p.n / 2 - 0.5, 0), p.n - 1.001), X = g(x), Y = g(y), i = Math.floor(X), j = Math.floor(Y), u = X - i, v = Y - j, o = j * p.n + i, m = p.top;
  return (m[o]! * (1 - u) + m[o + 1]! * u) * (1 - v) + (m[o + p.n]! * (1 - u) + m[o + p.n + 1]! * u) * v;
}

/** Octaves from `long` down to `cut`, each fading in; amplitude by the power h of the length. */
export function fbm(x: number, y: number, z: number, long: number, short: number, cut: number, h: number, s: number): number {
  let l = long, sum = 0, all = 0, a = 1; const r = 2.03, k = r ** -h;
  for (let o = 0; l >= short; o++) { all += a * a; const w = sat((l / cut - 1.6) / 1.6); if (w > 0) sum += a * w * grain([x / l + 17.3 * o, y / l - 9.1 * o, z / l + 4.7 * o], s + o * 131); a *= k; l /= r; }
  return sum / Math.sqrt(Math.max(all, 1e-9));
}
/** Level that the fog reaches at a place, m, and how thick it is under it, 1/m: long low swells and patches in it. */
export function fogIn(p: Pool, x: number, y: number, z = topAt(p, x, y)): { top: number; k: number } {
  const n = 1.5 * fbm(x / 1100, y / 1100, z / 500, 1, 0.06, 0.02, 0.45, 91), big = 1.5 * grain([x / 6500, y / 6500, 0.3], 92);
  return { top: topAt(p, x, y) + 55 * n + 40 * big, k: p.k * (0.55 + 0.45 * smooth(-0.9, 0.5, big + 0.5 * n)) };
}
/** `fog_ext` itself, at a height z. */
export function thickness(p: Pool, x: number, y: number, z: number): number { if (z > topAt(p, x, y) + 160) return 0; const f = fogIn(p, x, y, z); return f.k * smooth(28, -55, z - f.top); }
