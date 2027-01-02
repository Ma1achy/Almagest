import * as det from '../../../../core/math/det';
import { GOLD, Mesh, Rand, TAU, type Vector3, basis, cross, dot, mad, mix, noise as noise4, rot, sat, scale, sub, tube, unit } from '../kit';
const noise = (x: number, y: number, z = 0, s = 1): number => noise4(x, y, z, s);
type Metres = number;
type Radians = number;
type UnitShare = number;
export interface Petal {
  L: Metres;
  W: Metres;
  open: Radians;
  curl: Radians;
  wide?: UnitShare;
  claw?: UnitShare;
  end?: number;
  dish?: number;
  ruff?: number;
  notch?: number;
  foot?: Vector3;
  tip?: Vector3;
}
export interface Bloom { n: number; p: Petal;   rings?: number;   stamens?: number; reach?: number;   disc?: number; jitter?: number }
export function petal(M: Mesh, o: Vector3, d: Vector3, x: Vector3, s: Petal, mat: number, far: number, seed: number): void {
  const nu = far > 2 ? 2 : far > 1 ? 4 : 8, nv = far > 2 ? 2 : far > 1 ? 4 : 10, y = unit(cross(d, x)), wide = s.wide ?? 0.62, claw = s.claw ?? 0.22, end = s.end ?? 0.5, P: Vector3[][] = [], foot = s.foot ?? [1, 1, 1], tip = s.tip ?? [1, 1, 1], hw = (v: number) => s.W * (v < wide ? mix(claw, 1, det.pow(det.sin(Math.PI / 2 * v / wide), 1.2)) : det.pow(Math.max(0.0, 1 - det.whole(((v - wide) / (1 - wide)), 2)), end));
  let a = o, v0 = 0; for (let j = 0; j <= nv; j++) { const v = 1 - det.pow((1 - j / nv), 1.5), th = s.open + s.curl * v, t = mad(scale(d, det.cos(th)), x, det.sin(th)), nn = mad(scale(d, det.sin(th)), x, -det.cos(th)); a = mad(a, t, (v - v0) * s.L); v0 = v; const w = Math.max(hw(Math.min(v, 0.995)), 0.02 * s.W), row: Vector3[] = [];
    for (let i = 0; i <= nu; i++) { const u = i / nu * 2 - 1, r = (s.ruff ?? 0) * s.W * v * v * (0.7 * noise(u * 2.6 + seed, v * 2.2, seed * 0.37, 5) + 0.45 * Math.abs(u) * noise(u * 6 + seed, v * 7, seed * 0.7, 6)), back = -(s.notch ?? 0) * s.L * det.exp(-(det.whole((u / 0.28), 2))) * det.whole(v, 6); row.push(mad(mad(mad(a, y, u * w * (1 - 0.12 * (s.dish ?? 0) * u * u)), nn, (s.dish ?? 0.2) * w * u * u + r), t, back)); } P.push(row); }
  const b = M.nv; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const q = P[j]!, e = sub(q[Math.min(nu, i + 1)]!, q[Math.max(0, i - 1)]!), f = sub(P[Math.min(nv, j + 1)]![i]!, P[Math.max(0, j - 1)]![i]!), n = cross(f, e), v = 1 - det.pow((1 - j / nv), 1.5); M.vert(q[i]!, det.hypot(...n) > 1e-14 ? unit(n) : d, i / nu * 2 - 1, v, [mix(foot[0], tip[0], v), mix(foot[1], tip[1], v), mix(foot[2], tip[2], v)]); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = b + j * (nu + 1) + i; M.tri(k, k + 1, k + nu + 2, mat); M.tri(k, k + nu + 2, k + nu + 1, mat); }
}
export function bloom(M: Mesh, R: Rand, o: Vector3, d: Vector3, s: Bloom, mat: number, mid: number, far: number, size = 1): void {
  const [a, b] = basis(d), t0 = R.u() * TAU, J = s.jitter ?? 0.12; for (let r = 0; r < (s.rings ?? 1); r++) { const k = 1 - 0.55 * r / (s.rings ?? 1), n = Math.max(3, Math.round(s.n * (r ? 1 - 0.4 * r / (s.rings ?? 1) : 1) / (far > 2 && s.n > 8 ? 2 : 1))); for (let i = 0; i < n; i++) { const q = t0 + r * GOLD + TAU * (i + J * (R.u() - 0.5)) / n, x = mad(scale(a, det.cos(q)), b, det.sin(q)), z = (1 + J * (R.u() - 0.5)) * size * k; petal(M, mad(mad(o, x, (s.disc ?? 0.06) * 0.6 * s.p.L * size), d, 0.0004 * (i % 2)), d, x, { ...s.p, L: s.p.L * z, W: s.p.W * z * (far > 2 && s.n > 8 ? 2 : 1), open: s.p.open * (1 - 0.6 * r / (s.rings ?? 1)) + J * (R.u() - 0.5) }, mat, far, R.u() * 50); } }
  if (s.disc) dome(M, o, d, s.disc * s.p.L * size, 0.55, mid, far, R.u() * 9); const ns = far > 1 ? (s.stamens ?? 0) >> 2 : s.stamens ?? 0; for (let i = 0; i < ns; i++) { const q = i * GOLD, e = 0.15 + 0.6 * Math.sqrt((i + 0.5) / ns), x = mad(scale(a, det.cos(q)), b, det.sin(q)), z = mad(scale(d, det.cos(e)), x, det.sin(e)), l = (s.reach ?? 0.4) * s.p.L * size * (0.8 + 0.4 * R.u()), g = mad(o, z, l), th = l * 0.018 * (far > 1 ? 2 : 1); tube(M, [o, mad(o, z, l * 0.6), g, mad(g, z, l * 0.10), mad(g, z, l * 0.16)], [th, th * 0.8, th * 0.8, th * 3.2, th * 1.2], 4, mid, {}); }
}
export function dome(M: Mesh, o: Vector3, d: Vector3, r: number, high: number, mat: number, far: number, seed = 1): void { const [a, b] = basis(d), n = far > 2 ? 10 : far > 1 ? 40 : 170; for (let i = 0; i < n; i++) { const s = Math.sqrt((i + 0.5) / n), q = i * GOLD, x = mad(scale(a, det.cos(q)), b, det.sin(q)), c = mad(mad(o, x, r * s), d, r * high * Math.sqrt(1 - s * s * 0.96)), nn = unit(mad(scale(d, 1.2 - 0.6 * s), x, s * 0.9)), w = r * 1.05 / Math.sqrt(n), h = w * (1.1 + 0.5 * noise(i, seed, 1)), t = 0.65 + 0.5 * s; tube(M, [mad(c, nn, -w), c, mad(c, nn, h)], [w * 0.95, w * 0.85, w * 0.25], far > 1 ? 4 : 5, mat, { col: [t, t, t] }); } }
export function bell(M: Mesh, o: Vector3, d: Vector3, L: number, prof: (v: number) => number, R0: number, lobes: number, flare: number, mat: number, far: number, foot: Vector3 = [1, 1, 1], tip: Vector3 = [1, 1, 1], cut = 0.28): void {
  const nu = far > 2 ? 6 : far > 1 ? lobes * 2 : lobes * 6, nv = far > 1 ? 3 : 10, [a, b] = basis(d), k = M.nv, P = (i: number, j: number): Vector3 => { const q = TAU * i / nu, v = j / nv, c = 0.5 + 0.5 * det.cos(q * lobes), l = L * v * (1 - cut * (1 - det.pow(c, 0.6)) * det.whole(v, 4)), r = R0 * (prof(v) + flare * det.whole(v, 6) * (0.4 + 0.6 * c)), x = mad(scale(a, det.cos(q)), b, det.sin(q)); return mad(mad(o, x, r), d, l - flare * R0 * det.whole(v, 10) * 0.6 * c); };
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = P(i, j), n = cross(sub(P(i + 1, j), P(i - 1, j)), sub(P(i, Math.min(nv, j + 1)), P(i, Math.max(0, j - 1)))), v = j / nv; M.vert(p, unit(n), det.cos(TAU * i / nu * lobes), v, [mix(foot[0], tip[0], v), mix(foot[1], tip[1], v), mix(foot[2], tip[2], v)]); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const q = k + j * (nu + 1) + i; M.tri(q, q + 1, q + nu + 2, mat); M.tri(q, q + nu + 2, q + nu + 1, mat); }
}
export function globe(M: Mesh, p: Vector3, r: Vector3, mat: number, n = 6, col: Vector3 = [1, 1, 1], lump = 0, seed = 0): void { const b = M.nv, w = 2 * n + 1, P = (i: number, j: number): Vector3 => { const t = Math.PI * j / n, a = Math.PI * (i % (2 * n)) / n, d: Vector3 = [det.sin(t) * det.cos(a), det.sin(t) * det.sin(a), det.cos(t)], k = 1 + (lump ? lump * noise(d[0] * 2.4 + seed, d[1] * 2.4, d[2] * 2.4, 9) : 0); return [p[0] + d[0] * r[0] * k, p[1] + d[1] * r[1] * k, p[2] + d[2] * r[2] * k]; }; for (let j = 0; j <= n; j++) for (let i = 0; i < w; i++) { const q = P(i, j); M.vert(q, unit([(q[0] - p[0]) / det.whole(r[0], 2), (q[1] - p[1]) / det.whole(r[1], 2), (q[2] - p[2]) / det.whole(r[2], 2) + 1e-9]), i / n, j / n, col); } for (let j = 0; j < n; j++) for (let i = 0; i < 2 * n; i++) { const a = b + j * w + i; M.tri(a, a + w, a + w + 1, mat); M.tri(a, a + w + 1, a + 1, mat); } }
void dot; void rot; void sat;
