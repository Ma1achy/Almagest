// source: cloud/buildings 18d744f11 buildings/boat/float.ts
import { cos, sin, tan } from '../../../core/math/det';
import type { Vector3 } from '../../../core/physics/matter/types';
export const RHO = 1025, GRAVITY_M_S2 = 9.81;
export interface Mass { m: number; at: Vector3; name: string }
export interface Pose { z: number; trim: number; heel: number }
export interface Bath { readonly densityKgM3: number; readonly gravityMS2: number }
const SEA: Bath = { densityKgM3: RHO, gravityMS2: GRAVITY_M_S2 };
export interface Body { stations: { x: number; p: [number, number][] }[] }
const cut = (p: [number, number][], h: (y: number) => number): [number, number, number] => {
  let a = 0, cy = 0, cz = 0; const q: [number, number][] = [];
  for (let i = 0; i < p.length; i++) {
    const s = p[i]!, t = p[(i + 1) % p.length]!, ds = h(s[0]) - s[1], dt = h(t[0]) - t[1];
    if (ds >= 0) q.push(s);
    if (ds * dt < 0) { const k = ds / (ds - dt); q.push([s[0] + (t[0] - s[0]) * k, s[1] + (t[1] - s[1]) * k]); }
  }
  for (let i = 0; i < q.length; i++) {
    const s = q[i]!, t = q[(i + 1) % q.length]!, c = s[0] * t[1] - t[0] * s[1];
    a += c / 2; cy += (s[0] + t[0]) * c / 6; cz += (s[1] + t[1]) * c / 6;
  }
  return Math.abs(a) < 1e-12 ? [0, 0, 0] : [Math.abs(a), cy / a, cz / a];
};
function waterPlane(o: Pose): (xM: number, yM: number) => number {
  const trim = tan(o.trim), heel = tan(o.heel);
  const middleM = -o.z / cos(o.trim) / cos(o.heel);
  return (xM, yM) => middleM - xM * trim - yM * heel;
}

export function draughtOf(body: Body, pose: Pose): number {
  const plane = waterPlane(pose);
  const deepestM = Math.max(...body.stations.map(({ x, p }) => Math.max(...p.map(([y, z]) => plane(x, y) - z))));
  return deepestM * cos(pose.trim) * cos(pose.heel);
}

export function wetted(b: Body, o: Pose): { V: number; at: Vector3 } {
  let V = 0, X = 0, Y = 0, Z = 0; const S = b.stations, plane = waterPlane(o);
  const A = S.map(s => cut(s.p, y => plane(s.x, y)));
  for (let i = 0; i + 1 < S.length; i++) {
    const d = Math.abs(S[i + 1]!.x - S[i]!.x) / 2;
    for (const j of [i, i + 1]) { const [a, y, z] = A[j]!; V += a * d; X += a * d * S[j]!.x; Y += a * d * y; Z += a * d * z; }
  }
  return V > 0 ? { V, at: [X / V, Y / V, Z / V] } : { V: 0, at: [0, 0, 0] };
}
export const total = (m: Mass[]): { m: number; at: Vector3 } => {
  const M = m.reduce((a, q) => a + q.m, 0);
  const centreM = (axis: number) => m.reduce((sum, part) => sum + part.m * part.at[axis]!, 0) / M;
  return { m: M, at: [centreM(0), centreM(1), centreM(2)] };
};
function off(b: Body, w: { m: number; at: Vector3 }, o: Pose, push: number, bath: Bath): [number, number, number] {
  const u = wetted(b, o), ct = cos(o.trim), st = sin(o.trim), ch = cos(o.heel), sh = sin(o.heel);
  const d: Vector3 = [u.at[0] - w.at[0], u.at[1] - w.at[1], u.at[2] - w.at[2]];
  const along = d[0] * ct - d[2] * st, across = d[1] * ch - d[2] * sh;
  return [(u.V * bath.densityKgM3 - w.m) / w.m, along, across + push / (w.m * bath.gravityMS2)];
}
export function rest(b: Body, mass: Mass[], push = 0, bath: Bath = SEA): Pose & { sinks: boolean; GM: number; mass: number } {
  const w = total(mass), o: Pose = { z: 0, trim: 0, heel: 0 }, zs = b.stations.flatMap(s => s.p.map(p => p[1]));
  const lo = -Math.max(...zs), hi = -Math.min(...zs); let a = lo, c = hi;
  for (let i = 0; i < 40; i++) { const m = (a + c) / 2; if (wetted(b, { z: m, trim: 0, heel: 0 }).V * bath.densityKgM3 > w.m) a = m; else c = m; }
  o.z = (a + c) / 2; const sinks = o.z < lo + 1e-3;
  for (let k = 0; k < 40 && !sinks; k++) {
    const f = off(b, w, o, push, bath), e = 1e-4;
    const J = (['z', 'trim', 'heel'] as const).map(n => {
      const q = { ...o, [n]: o[n] + e }, g = off(b, w, q, push, bath);
      return g.map((v, i) => (v - f[i]!) / e);
    });
    const M = [0, 1, 2].map(r => [J[0]![r]!, J[1]![r]!, J[2]![r]!, -f[r]!]);
    for (let i = 0; i < 3; i++) {
      let p = i; for (let r = i; r < 3; r++) if (Math.abs(M[r]![i]!) > Math.abs(M[p]![i]!)) p = r;
      [M[i], M[p]] = [M[p]!, M[i]!]; const d = M[i]![i]! || 1e-9;
      for (let r = 0; r < 3; r++) if (r !== i) { const q = M[r]![i]! / d; for (let c2 = i; c2 < 4; c2++) M[r]![c2]! -= q * M[i]![c2]!; }
    }
    const s = [0, 1, 2].map(i => M[i]![3]! / (M[i]![i]! || 1e-9));
    const lim = Math.min(1, 0.2 / Math.max(1e-9, Math.abs(s[1]!)), 0.2 / Math.max(1e-9, Math.abs(s[2]!)), 0.5 * (hi - lo) / Math.max(1e-9, Math.abs(s[0]!)));
    o.z += s[0]! * lim; o.trim += s[1]! * lim; o.heel += s[2]! * lim;
    if (Math.abs(s[0]!) + Math.abs(s[1]!) + Math.abs(s[2]!) < 1e-7) break;
  }
  const e = 0.01, r0 = off(b, w, o, push, bath)[2], r1 = off(b, w, { ...o, heel: o.heel + e }, push, bath)[2];
  return { ...o, sinks, GM: (r1 - r0) / e * -1, mass: w.m };
}
