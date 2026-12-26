/**
 * Rays round one hole, spinning or not: the separable polynomial form in Mino time. Ported line by line from the lensing study's metrics.py (docs/ports/port-lensing.md).
 * Lengths in GM/c^2. State y = (u, u', n, n', psi): u = 1 / r, n a unit direction, psi the rotation about the spin axis.
 * A backward ray is a photon running along the line of sight round a hole of opposite spin: callers hand in -a. Its twin on the chip is engine/light/lens/shaders/kerr.wgsl.
 */
export type V3 = [number, number, number];
export type State = number[];
export interface Started { y: State; lam: number; eta: number; /** Energy at infinity over that at the start. */ energy: number }

/** `x`: along the direction outward, as long as the Boyer-Lindquist radius; `d`: direction for the observer whom space carries round. */
export function kerrStart(x: V3, d: V3, a: number): Started {
  const r = Math.sqrt(x[0] ** 2 + x[1] ** 2 + x[2] ** 2), n = [x[0] / r, x[1] / r, x[2] / r] as V3, ct = n[2], st2 = Math.max(1 - ct * ct, 1e-28), st = Math.sqrt(st2);
  const ph: V3 = st > 1e-13 ? [-n[1] / st, n[0] / st, 0] : [0, 1, 0], th: V3 = [ph[1] * ct, -ph[0] * ct, -st];
  const dr = d[0] * n[0] + d[1] * n[1] + d[2] * n[2], dth = d[0] * th[0] + d[1] * th[1] + d[2] * th[2], dph = d[0] * ph[0] + d[1] * ph[1];
  const S = r * r + a * a * ct * ct, D = r * r - 2 * r + a * a, A = (r * r + a * a) ** 2 - D * a * a * st2, om = 2 * a * r / A, alp = Math.sqrt(S * D / A), gph = Math.sqrt(A / S);
  const E = alp + om * gph * st * dph, lam = gph * dph / E * st, w = [0, 1, 2].map(i => th[i]! * (Math.sqrt(S) * dth / E) + ph[i]! * (gph * dph / E));
  const q = w[0]! ** 2 + w[1]! ** 2 + w[2]! ** 2 - a * a * ct * ct, rp = Math.sqrt(S * D) * dr / E;
  return { y: [1 / r, -rp / (r * r), n[0], n[1], n[2], w[0]!, w[1]!, w[2]!, 0], lam, eta: q - lam * lam, energy: E };
}
export const kerrRate = (u: number, a: number, lam: number) => a * u * (2 - a * lam * u) / (1 - 2 * u + a * a * u * u);
export const kerrH = (u: number, a: number, lam: number, eta: number, N: number) => 2 / N / Math.sqrt(1 + 0.25 * Math.abs(eta + lam * lam) + 4.5 * (eta + (lam - a) ** 2) * u);

/** One Nystrom step of the fourth order: three evaluations, no root. */
export function kerrStep(y: State, a: number, lam: number, eta: number, h: number): State {
  const k = eta + (lam - a) ** 2, q = eta + lam * lam, c1 = a * a - lam * lam - eta, c3 = -2 * a * a * eta, aa = a * a, [u, v, n0, n1, n2, m0, m1, m2, psi] = y as [number, number, number, number, number, number, number, number, number];
  const F = (x: number) => x * (c1 + x * (3 * k + c3 * x)), G = (z: number) => -(q + 2 * aa * z * z), f0 = F(u), g0 = G(n2), a0 = g0 * n0, a1 = g0 * n1, a2 = g0 * n2 + aa * n2;
  const h2 = h * 0.5, h8 = h * h / 8, ub = u + h2 * v + h8 * f0, b0 = n0 + h2 * m0 + h8 * a0, b1 = n1 + h2 * m1 + h8 * a1, b2 = n2 + h2 * m2 + h8 * a2, f1 = F(ub), g1 = G(b2), e0 = g1 * b0, e1 = g1 * b1, e2 = g1 * b2 + aa * b2;
  const hh = h * h / 2, uc = u + h * v + hh * f1, p0 = n0 + h * m0 + hh * e0, p1 = n1 + h * m1 + hh * e1, p2 = n2 + h * m2 + hh * e2, f2 = F(uc), g2 = G(p2), d0 = g2 * p0, d1 = g2 * p1, d2 = g2 * p2 + aa * p2;
  const s6 = h * h / 6, h6 = h / 6, u1 = u + h * v + s6 * (f0 + 2 * f1);
  return [u1, v + h6 * (f0 + 4 * f1 + f2), n0 + h * m0 + s6 * (a0 + 2 * e0), n1 + h * m1 + s6 * (a1 + 2 * e1), n2 + h * m2 + s6 * (a2 + 2 * e2),
    m0 + h6 * (a0 + 4 * e0 + d0), m1 + h6 * (a1 + 4 * e1 + d1), m2 + h6 * (a2 + 4 * e2 + d2), psi + h6 * (kerrRate(u, a, lam) + 4 * kerrRate(ub, a, lam) + kerrRate(u1, a, lam))];
}

const P = 10;
/** Taylor coefficients of the tenth order, [power][u, n], and the step that they allow at this tolerance: the same polynomial is the path between steps. */
export function kerrTaylor(y: State, a: number, lam: number, eta: number, tol: number): { C: number[][]; h: number } {
  const k = eta + (lam - a) ** 2, q = eta + lam * lam, c1 = a * a - lam * lam - eta, c3 = -2 * a * a * eta, aa = a * a, C = Array.from({ length: P + 1 }, () => [0, 0, 0, 0]), U2 = new Array<number>(P + 1).fill(0), Z2 = U2.slice();
  C[0] = [y[0]!, y[2]!, y[3]!, y[4]!]; C[1] = [y[1]!, y[5]!, y[6]!, y[7]!];
  for (let m = 0; m < P - 1; m++) {
    let s = 0, z = 0;
    for (let i = 0; i <= m; i++) { s += C[i]![0]! * C[m - i]![0]!; z += C[i]![3]! * C[m - i]![3]!; }
    U2[m] = s; Z2[m] = z; let u3 = 0, z0 = 0, z1 = 0, z2 = 0;
    for (let i = 0; i <= m; i++) { u3 += U2[i]! * C[m - i]![0]!; z0 += Z2[i]! * C[m - i]![1]!; z1 += Z2[i]! * C[m - i]![2]!; z2 += Z2[i]! * C[m - i]![3]!; }
    const f = 1 / ((m + 1) * (m + 2)), c = C[m]!;
    C[m + 2] = [f * (c1 * c[0]! + 3 * k * s + c3 * u3), f * (-q * c[1]! - 2 * aa * z0), f * (-q * c[2]! - 2 * aa * z1), f * ((aa - q) * c[3]! - 2 * aa * z2)];
  }
  const big = (i: number) => Math.max(...C[i]!.map(Math.abs)) + 1e-300;
  return { C, h: Math.min((tol / big(P)) ** (1 / P), (tol / big(P - 1)) ** (1 / (P - 1))) };
}
/** The state a step `h` on, by those coefficients; the rotation is left as it was in `y`. */
export function horner(C: number[][], h: number, y: State): State {
  const o = y.slice();
  for (let j = 0; j < 4; j++) { let s = 0, v = 0; for (let i = P; i >= 0; i--) { v = v * h + s; s = s * h + C[i]![j]!; } o[j ? j + 1 : 0] = s; o[j ? j + 4 : 1] = v; }
  return o;
}
const X5 = [0.04691007703066802, 0.23076534494715845, 0.5, 0.7692346550528415, 0.9530899229693319], W5 = [0.11846344252809454, 0.23931433524968324, 0.28444444444444444, 0.23931433524968324, 0.11846344252809454];
/** Rotation over the step, by five points on that polynomial. */
export function gaussPsi(C: number[][], h: number, a: number, lam: number): number {
  let s = 0;
  for (let i = 0; i < 5; i++) { let u = 0; for (let j = P; j >= 0; j--) u = u * h * X5[i]! + C[j]![0]!; s += W5[i]! * kerrRate(u, a, lam); }
  return s * h;
}
/** Place (along the direction, as long as r) and direction for the observer whom space carries round. */
export function kerrPlace(y: State, a: number, lam: number, least: number): { x: V3; d: V3 } {
  const r = 1 / Math.max(y[0]!, least), c = Math.cos(y[8]!), s = Math.sin(y[8]!); let n = [c * y[2]! - s * y[3]!, s * y[2]! + c * y[3]!, y[4]!];
  const l = Math.sqrt(n[0]! ** 2 + n[1]! ** 2 + n[2]! ** 2); n = n.map(v => v / l);
  const w = [c * y[5]! - s * y[6]!, s * y[5]! + c * y[6]!, y[7]!], ct = n[2]!, st2 = Math.max(1 - ct * ct, 1e-28), S = r * r + a * a * ct * ct, D = Math.max(r * r - 2 * r + a * a, 1e-12), A = (r * r + a * a) ** 2 - D * a * a * st2, rs = 1 / Math.sqrt(S), d = w.map(v => v * rs);
  if (st2 > 1e-20) { const f = lam / st2 * (Math.sqrt(S / A) - rs); d[0]! -= f * n[1]!; d[1]! += f * n[0]!; }
  const along = -y[1]! * r * r / Math.sqrt(S * D), e = d.map((v, i) => v + n[i]! * along), m = Math.sqrt(e[0]! ** 2 + e[1]! ** 2 + e[2]! ** 2);
  return { x: n.map(v => v * r) as V3, d: e.map(v => v / m) as V3 };
}
/** Boyer-Lindquist radius of an isotropic one, and back: the outer root. */
export const blFromIso = (rho: number, a: number) => rho * (1 + 1 / rho + (1 - a * a) / (4 * rho * rho));
export const isoFromBl = (r: number, a: number) => { const b = r - 1; return 0.5 * (b + Math.sqrt(Math.max(b * b - (1 - a * a), 0))); };
