type Three = readonly [number, number, number];
interface Shape { nt: number; nv: number; p: { a: ArrayLike<number> }; c: { a: ArrayLike<number> }; f: { a: ArrayLike<number> }; m: ArrayLike<number> }
interface Stuff { refl: Three; tran?: Three }
export interface Drawn { mesh: Shape[]; mat: Stuff[]; obj: { mesh?: number; m: ArrayLike<number>; tint?: Three }[][] }
export interface Measured { triangles: number; areaM2: number; highM: number; refl: number[]; tran: number[] }

interface Sum { nt: number; area: number; refl: number[]; tran: number[]; high: (m: ArrayLike<number>) => number }
function sumOf(M: Shape, mat: readonly Stuff[]): Sum {
  let area = 0;
  const refl = [0, 0, 0], tran = [0, 0, 0], at = (v: number, k: number) => M.p.a[3 * v + k]!;
  for (let i = 0; i < M.nt; i++) {
    const [a, b, c] = [M.f.a[3 * i]!, M.f.a[3 * i + 1]!, M.f.a[3 * i + 2]!];
    const u = [0, 1, 2].map(k => at(b, k) - at(a, k)), v = [0, 1, 2].map(k => at(c, k) - at(a, k));
    const A = Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2;
    const s = mat[M.m[i]!]!;
    area += A;
    for (let k = 0; k < 3; k++) {
      const tint = (M.c.a[3 * a + k]! + M.c.a[3 * b + k]! + M.c.a[3 * c + k]!) / 3;
      refl[k]! += A * tint * s.refl[k]!;
      tran[k]! += A * tint * (s.tran?.[k] ?? 0);
    }
  }
  return { nt: M.nt, area, refl, tran, high: m => { let h = 0; for (let v = 0; v < M.nv; v++) h = Math.max(h, m[8]! * at(v, 0) + m[9]! * at(v, 1) + m[10]! * at(v, 2) + m[11]!); return h; } };
}
export function measure(sc: Drawn, object: number): Measured {
  const known = new Map<number, Sum>(), out = { triangles: 0, areaM2: 0, highM: 0, refl: [0, 0, 0], tran: [0, 0, 0] };
  for (const part of sc.obj[object]!) {
    if (part.mesh === undefined) continue;
    let s = known.get(part.mesh);
    if (!s) known.set(part.mesh, s = sumOf(sc.mesh[part.mesh]!, sc.mat));
    const { m, tint = [1, 1, 1] } = part, size2 = Math.hypot(m[0]!, m[4]!, m[8]!) ** 2;
    out.triangles += s.nt;
    out.areaM2 += size2 * s.area;
    out.highM = Math.max(out.highM, s.high(m));
    for (let k = 0; k < 3; k++) { out.refl[k]! += size2 * tint[k]! * s.refl[k]!; out.tran[k]! += size2 * tint[k]! * s.tran[k]!; }
  }
  for (const c of [out.refl, out.tran]) for (let k = 0; k < 3; k++) c[k]! /= out.areaM2 || 1;
  return out;
}
export const rowOf = (m: Measured): number[] => [m.triangles, ...[m.areaM2, m.highM, ...m.refl, ...m.tran].map(v => Number(v.toPrecision(7)))];
export const alone = (mesh: Shape, mat: readonly Stuff[]): Drawn => ({ mesh: [mesh], mat: [...mat], obj: [[{ mesh: 0, m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0] }]] });

export const STANDING = [{ age: 1, seed: 3, crowd: 0 }, { age: 0.45, seed: 40, crowd: 0.8 }] as const;
interface Skeleton { H: number; D: number; R: number; base: number; n: number; at: unknown[]; P: readonly (readonly number[])[]; r: readonly number[] }
export function skeletonRow(K: Skeleton): number[] {
  let long = 0, thick = 0;
  for (let i = 0; i < K.n; i++) { long += Math.hypot(...K.P[i]!); thick += Math.max(0, K.r[i]!); }
  return [K.H, K.D, K.R, K.base, K.n, K.at.length, long, thick].map(v => Number(v.toPrecision(7)));
}
