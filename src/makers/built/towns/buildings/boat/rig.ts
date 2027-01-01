// source: cloud/buildings 18d744f11 buildings/boat/rig.ts
import { pow } from '../../../../../core/math/det';
import { type Hands, type Vector3, add, cross, lerp, mix, noise, scale, smooth, sub, unit } from '../../architecture/buildings/solid.ts';
export function rope(H: Hands, a: Vector3, b: Vector3, t = 0.014, slack = 0, name = 'rope'): void {
  const n = slack ? 8 : 1; let p = a;
  for (let i = 1; i <= n; i++) {
    const u = i / n, q = add(lerp(a, b, u), [0, 0, -slack * 4 * u * (1 - u)]);
    H.beam(p, q, t, t, name, { round: true, cap: false }); p = q;
  }
}
export interface Wind { to: number; v: number }
export const apparent = (w: Wind, U: number): Wind => {
  const x = Math.cos(w.to) * w.v - U, y = Math.sin(w.to) * w.v;
  return { to: Math.atan2(y, x), v: Math.hypot(x, y) };
};
export interface Set { sheet: number; draft: number; twist: number; shake: number; push: [number, number] }
export function trim(a: Wind, heel = 0): Set {
  const from = Math.atan2(Math.sin(a.to + Math.PI), Math.cos(a.to + Math.PI)), off = Math.abs(from), lee = from > 0 ? -1 : 1;
  const close = 32 * Math.PI / 180, best = 0.30, out = Math.max(0.10, Math.min(1.42, off - best));
  const shake = smooth(close, close * 0.62, off), al = off - out, q = 0.5 * 1.22 * a.v * a.v;
  const cl = al < 0.38 ? 1.35 * Math.sin(al * 2.6) / Math.sin(0.988) * 1 : 1.35 * Math.max(0, Math.cos((al - 0.38) * 1.35));
  const cd = 0.06 + 1.25 * Math.sin(al) ** 2, L = q * cl * (1 - shake), D = q * cd * (1 - 0.8 * shake);
  return {
    sheet: lee * out, draft: mix(0.13, 0.085, smooth(5, 13, a.v)) * (1 - 0.6 * shake),
    twist: mix(0.10, 0.30, smooth(4, 14, a.v)) + 0.1 * heel, shake,
    push: [L * Math.sin(off) - D * Math.cos(off), lee * (L * Math.cos(off) + D * Math.sin(off))],
  };
}
export function sail(
  H: Hands, c: [Vector3, Vector3, Vector3, Vector3], S: Set, lee: Vector3,
  o: { mat: string; panels?: number; along?: boolean; reef?: number; patch?: number; t?: number; roach?: number },
): void {
  const nx = 18, ny = 22, m = H.mat(o.mat), sd = H.seed & 63, pn = o.panels ?? 6, t = o.t ?? 0, w = Math.hypot(...sub(c[1], c[0]));
  const P = (u: number, v: number): Vector3 => {
    const base = lerp(lerp(c[0], c[1], u), lerp(c[3], c[2], u), v), wv = mix(w, Math.hypot(...sub(c[2], c[3])), v);
    const full = S.draft * wv * 4 * 0.66 * pow(u, 0.72) * (1 - u) * 1.55 * pow(Math.sin(Math.PI * mix(0.06, 0.93, v)), 0.4);
    const tw = S.twist * wv * v * (1 - v * 0.35) * u * u * 0.5;
    const sh = S.shake * 0.10 * wv * u * Math.sin(9 * u - 11 * t + 3 * v + sd) + (0.012 + 0.05 * S.shake) * wv * u * u * Math.sin(5 * v * 3.1 - 8.3 * t + sd);
    const cr = 0.006 * wv * noise(u * 5, v * 9, 1, sd), rch = (o.roach ?? 0) * u * u * Math.sin(Math.PI * v) * 0;
    return add(base, scale(lee, full + tw + sh + cr + rch));
  };
  const b = H.M.nv;
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const u = i / nx, v = j / ny, e = 0.012;
    const n = unit(cross(sub(P(Math.min(1, u + e), v), P(Math.max(0, u - e), v)), sub(P(u, Math.min(1, v + e)), P(u, Math.max(0, v - e)))));
    const k = v * pn * (1 + 0.15 * u), seam = Math.abs(k - Math.round(k)) < 0.045 ? 0.86 : 1;
    const tone = seam * (1 + 0.07 * noise(Math.floor(k), 1, 1, sd) + 0.05 * noise(u * 3, v * 3, 2, sd) - 0.12 * smooth(0.12, 0, v));
    H.vert(P(u, v), n, u * w, v * w, [tone, tone, tone * 0.98]);
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = b + j * (nx + 1) + i; H.M.tri(a, a + 1, a + nx + 2, m); H.M.tri(a, a + nx + 2, a + nx + 1, m);
  }
  for (const [e0, e1] of [[[0, 0], [1, 0]], [[1, 0], [1, 1]], [[0, 0], [0, 1]], [[0, 1], [1, 1]]] as const) {
    const k = 14;
    for (let i = 0; i < k; i++) {
      const A = P(mix(e0[0]!, e1[0]!, i / k), mix(e0[1]!, e1[1]!, i / k));
      const B = P(mix(e0[0]!, e1[0]!, (i + 1) / k), mix(e0[1]!, e1[1]!, (i + 1) / k));
      if (Math.hypot(...sub(A, B)) > 1e-3) H.beam(A, B, 0.022, 0.022, 'rope', { cap: false });
    }
  }
  for (let q = 1; q <= (o.reef ?? 0); q++) for (let i = 1; i < 9; i++) {
    const A = P(i / 9, 0.13 * q);
    for (const s of [-1, 1]) H.beam(add(A, scale(lee, s * 0.012)), add(A, add(scale(lee, s * 0.03), [0, 0, -0.22])), 0.009, 0.009, 'rope', { cap: false });
  }
}
