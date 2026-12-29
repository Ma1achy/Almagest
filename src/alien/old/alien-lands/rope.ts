// The old maker's own text (cloud/wild-worlds a1f5b459d, photoreal/tools/objects/alien-lands/rope.ts). Do not edit; ask it from outside.
// Shapes of things that hang: the catenary between two points, a strand with a little stiffness, and its slow swing (modes of a hanging chain, Bernoulli; PRIOR).
import { type V3, mad, mix, noise, sat, sub, unit } from '../living-ground/kit.ts';
/** Rope of length L between a and b, n pieces. Solves sinh(u)/u = sqrt(L^2 - v^2)/h by Newton. Too short a rope is drawn straight. */
export function catenary(a: V3, b: V3, L: number, n = 24): V3[] {
  const dx = b[0] - a[0], dy = b[1] - a[1], v = b[2] - a[2], h = Math.hypot(dx, dy), k = Math.sqrt(Math.max(0, L * L - v * v)) / Math.max(h, 1e-6); if (k <= 1.00001 || h < 1e-4) return Array.from({ length: n + 1 }, (_, i) => mad(a, sub(b, a), i / n));
  let u = k < 3 ? Math.sqrt(6 * (k - 1)) : Math.log(2 * k) + Math.log(Math.log(2 * k)); for (let i = 0; i < 40; i++) { const s = Math.sinh(u), f = s / u - k, d = (Math.cosh(u) * u - s) / (u * u), q = f / d; u -= q; if (Math.abs(q) < 1e-12) break; }
  const c = h / (2 * u), x0 = h / 2 - c * Math.atanh(v / L), z0 = a[2] - c * Math.cosh(-x0 / c), out: V3[] = []; for (let i = 0; i <= n; i++) { // even steps along the rope, not along the ground
    const s = L * i / n, t0 = Math.sinh(-x0 / c), x = x0 + c * Math.asinh(s / c + t0), f = x / h; out.push([a[0] + dx * f, a[1] + dy * f, z0 + c * Math.cosh((x - x0) / c)]); } return out;
}
const J0 = (x: number): number => { let s = 1, t = 1; const q = -x * x / 4; for (let k = 1; k < 30; k++) { t *= q / (k * k); s += t; } return s; }, ROOT = [2.404826, 5.520078, 8.653728];
/** Beat of mode m of a strand of length L under pull g, 1/s. */
export const beat = (L: number, g: number, m = 0): number => ROOT[m]! / 2 * Math.sqrt(g / L);
/** A strand that hangs from p. out: way it leaves its hold; stiff: length over which the stem keeps that way, m; wind: steady sideways push over weight; t: time, s; amp: swing at the foot, m. */
export function strand(p: V3, L: number, o: { out?: V3; stiff?: number; seed?: number; wind?: [number, number]; t?: number; g?: number; amp?: number; n?: number } = {}): V3[] {
  const n = o.n ?? Math.max(6, Math.round(L / 0.6)), g = o.g ?? 9.81, k = o.stiff ?? 0.25, sd = o.seed ?? 1, w = o.wind ?? [0, 0], q: V3[] = [p], d0 = unit(o.out ?? [0, 0, -1]); let c = p; const crook = 0.10 * sat(L / 6);
  for (let i = 1; i <= n; i++) { const s = L * (i - 0.5) / n, h = Math.exp(-s / k), a = noise(s * 0.5, sd * 3.3, 1, 5), b = noise(s * 0.5, sd * 3.3, 8, 5), d = unit([mix(w[0] + crook * a, d0[0], h), mix(w[1] + crook * b, d0[1], h), mix(-1, d0[2], h)]); c = mad(c, d, L / n); q.push(c); }
  const A = o.amp ?? 0; if (A) for (let i = 1; i <= n; i++) { const z = 1 - i / n; let x = 0, y = 0; for (let m = 0; m < 3; m++) { const f = J0(ROOT[m]! * Math.sqrt(z)) * A / (1 + 2.5 * m), b = beat(L, g, m); x += f * Math.sin(b * (o.t ?? 0) + sd * 2.1 + m); y += f * Math.sin(b * (o.t ?? 0) * 0.97 + sd * 5.3 + 2 * m) * 0.6; } q[i] = [q[i]![0] + x, q[i]![1] + y, q[i]![2] + 0.5 * (x * x + y * y) / L]; } return q;
}
