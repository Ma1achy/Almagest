// source: lensing study metrics.py (GM/c^2); GPU twin: engine/render/light/lens/path/kerr.wgsl
export type Vector3 = [number, number, number];
export type State = number[];
export interface Started { y: State; lam: number; eta: number;   energy: number }

export function kerrStart(x: Vector3, d: Vector3, a: number): Started {
  const r = Math.sqrt(x[0] ** 2 + x[1] ** 2 + x[2] ** 2), n = [x[0] / r, x[1] / r, x[2] / r] as Vector3, ct = n[2], st2 = Math.max(1 - ct * ct, 1e-28), st = Math.sqrt(st2);
  const ph: Vector3 = st > 1e-13 ? [-n[1] / st, n[0] / st, 0] : [0, 1, 0], th: Vector3 = [ph[1] * ct, -ph[0] * ct, -st];
  const dr = d[0] * n[0] + d[1] * n[1] + d[2] * n[2], dth = d[0] * th[0] + d[1] * th[1] + d[2] * th[2], dph = d[0] * ph[0] + d[1] * ph[1];
  const S = r * r + a * a * ct * ct, D = r * r - 2 * r + a * a, A = (r * r + a * a) ** 2 - D * a * a * st2, om = 2 * a * r / A, alp = Math.sqrt(S * D / A), gph = Math.sqrt(A / S);
  const E = alp + om * gph * st * dph, lam = gph * dph / E * st, w = [0, 1, 2].map(i => th[i]! * (Math.sqrt(S) * dth / E) + ph[i]! * (gph * dph / E));
  const q = w[0]! ** 2 + w[1]! ** 2 + w[2]! ** 2 - a * a * ct * ct, rp = Math.sqrt(S * D) * dr / E;
  return { y: [1 / r, -rp / (r * r), n[0], n[1], n[2], w[0]!, w[1]!, w[2]!, 0], lam, eta: q - lam * lam, energy: E };
}
export const kerrRate = (u: number, a: number, lam: number) => a * u * (2 - a * lam * u) / (1 - 2 * u + a * a * u * u);

const P = 10;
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
export function horner(C: number[][], h: number, y: State): State {
  const o = y.slice();
  for (let j = 0; j < 4; j++) { let s = 0, v = 0; for (let i = P; i >= 0; i--) { v = v * h + s; s = s * h + C[i]![j]!; } o[j ? j + 1 : 0] = s; o[j ? j + 4 : 1] = v; }
  return o;
}
const X5 = [0.04691007703066802, 0.23076534494715845, 0.5, 0.7692346550528415, 0.9530899229693319], W5 = [0.11846344252809454, 0.23931433524968324, 0.28444444444444444, 0.23931433524968324, 0.11846344252809454];
export function gaussPsi(C: number[][], h: number, a: number, lam: number): number {
  let s = 0;
  for (let i = 0; i < 5; i++) { let u = 0; for (let j = P; j >= 0; j--) u = u * h * X5[i]! + C[j]![0]!; s += W5[i]! * kerrRate(u, a, lam); }
  return s * h;
}
export function kerrPlace(y: State, a: number, lam: number, least: number): { x: Vector3; d: Vector3 } {
  const r = 1 / Math.max(y[0]!, least), c = Math.cos(y[8]!), s = Math.sin(y[8]!); let n = [c * y[2]! - s * y[3]!, s * y[2]! + c * y[3]!, y[4]!];
  const l = Math.sqrt(n[0]! ** 2 + n[1]! ** 2 + n[2]! ** 2); n = n.map(v => v / l);
  const w = [c * y[5]! - s * y[6]!, s * y[5]! + c * y[6]!, y[7]!], ct = n[2]!, st2 = Math.max(1 - ct * ct, 1e-28), S = r * r + a * a * ct * ct, D = Math.max(r * r - 2 * r + a * a, 1e-12), A = (r * r + a * a) ** 2 - D * a * a * st2, rs = 1 / Math.sqrt(S), d = w.map(v => v * rs);
  if (st2 > 1e-20) { const f = lam / st2 * (Math.sqrt(S / A) - rs); d[0]! -= f * n[1]!; d[1]! += f * n[0]!; }
  const along = -y[1]! * r * r / Math.sqrt(S * D), e = d.map((v, i) => v + n[i]! * along), m = Math.sqrt(e[0]! ** 2 + e[1]! ** 2 + e[2]! ** 2);
  return { x: n.map(v => v * r) as Vector3, d: e.map(v => v / m) as Vector3 };
}
export const blFromIso = (rho: number, a: number) => rho * (1 + 1 / rho + (1 - a * a) / (4 * rho * rho));
export const isoFromBl = (r: number, a: number) => { const b = r - 1; return 0.5 * (b + Math.sqrt(Math.max(b * b - (1 - a * a), 0))); };
