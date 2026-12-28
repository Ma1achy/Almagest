import { type Vector3, add, cross, dot, len, mad, rot, scale, sub, unit } from './kit';
import { type Limb, type Plan, type Pose, limbs, list, reach, where } from './anatomy';
type Metres = number;
type Degrees = number;
type UnitShare = number;
export interface Stance {
  trunk?: { move?: Vector3; pitch?: Degrees; yaw?: Degrees; roll?: Degrees };
  bend?: Record<string, [upDeg: Degrees, leftDeg: Degrees, gather?: number]>;
  step?: Record<string, Vector3>;
  aim?: Record<string, [upDeg: Degrees, outDeg: Degrees][]>;
  to?: Record<string, Vector3>;
  toward?: Record<string, [Vector3, UnitShare]>;
  ground?: (x: Metres, y: Metres) => Metres;
  joints?: (key: string, J: Vector3[], l: Limb) => Vector3[] | undefined;
  free?: boolean;
  lift?: string[];
  follow?: boolean;
}
export const RAD = Math.PI / 180;
export function bent(J: Vector3[], up: number, left: number, gather = 1): Vector3[] { const n = J.length - 1, d0 = unit(sub(J[1]!, J[0]!)), out: Vector3[] = [J[0]!]; let side = cross([0, 0, 1], d0); if (len(side) < 1e-3) side = [0, 1, 0]; side = unit(side); const w = Array.from({ length: n }, (_, i) => ((i + 1) / n) ** gather - (i / n) ** gather); let a = 0, b = 0; for (let i = 0; i < n; i++) { a += w[i]! * up * RAD; b += w[i]! * left * RAD; let d = sub(J[i + 1]!, J[i]!); d = rot(d, side, -a); d = rot(d, [0, 0, 1], b); out.push(add(out[i]!, d)); } return out; }
export function strike(P: Plan, rest: Limb[], s: Stance = {}): Limb[] {
  const G = s.ground ?? (() => 0), foot = new Map(rest.filter(l => l.a.does === 'bear').map(l => [l.key, l.joints[l.a.touch ?? l.joints.length - 1]!] as const)), first = rest[0]!.joints, mid = first.reduce((q, p) => add(q, scale(p, 1 / first.length)), [0, 0, 0] as Vector3), T = s.trunk ?? {};
  const pose: Pose = (key, J, l) => { const own = s.joints?.(key, J, l); if (own) return own; let K = J; if (!l.parent) { K = J.map(p => { let q = sub(p, mid); if (T.roll) q = rot(q, [1, 0, 0], T.roll * RAD); if (T.pitch) q = rot(q, [0, 1, 0], -T.pitch * RAD); if (T.yaw) q = rot(q, [0, 0, 1], T.yaw * RAD); return add(add(q, mid), T.move ?? [0, 0, 0]); }); }
    const b = s.bend?.[key] ?? s.bend?.[l.a.id]; if (b) K = bent(K, b[0], b[1] * (s.bend?.[key] ? 1 : l.side), b[2]); const am = s.aim?.[key] ?? s.aim?.[l.a.id]; if (am) { const q: Vector3[] = [K[0]!], Y = (T.yaw ?? 0) * RAD; am.forEach(([u, v], i) => { const L = len(sub(J[i + 1]!, J[i]!)), a = u * RAD, b = v * l.side * RAD + Y; q.push(add(q[i]!, scale([Math.cos(a) * Math.cos(b), Math.cos(a) * Math.sin(b), Math.sin(a)], L))); }); K = q; } const to = s.to?.[key] ?? s.to?.[l.a.id]; if (to) K = reach(K, to); const tw = s.toward?.[key] ?? s.toward?.[l.a.id]; if (tw && tw[1] > 0) { const e = K[K.length - 1]!; K = reach(K, add(scale(e, 1 - tw[1]), scale(tw[0], tw[1]))); }
    if (l.a.does === 'bear' && !s.free && !s.lift?.some(q => q === key || q === l.a.id)) { const f = foot.get(key)!, d = s.step?.[key] ?? s.step?.[l.a.id] ?? [0, 0, 0], e = l.a.d ?? l.a.w, thick = l.a.sole ?? 0.9 * e[e.length - 1]!, e0 = K[K.length - 1]!, x = (s.follow ? e0[0] : f[0]) + d[0], y = (s.follow ? e0[1] : f[1]) + d[1]; if (l.a.touch) { const n = l.a.touch, z = list(e, n / (K.length - 1)) * 0.9, A = reach(K.slice(0, n + 1), [x, y, G(x, y) + z + d[2]]), o = sub(A[n]!, K[n]!); K = [...A, ...K.slice(n + 1).map(p => add(p, o))]; } else K = reach(K, [x, y, G(x, y) + thick + d[2]], { hold: true }); } return K; };
  return limbs(P, pose, rest); }
export function steady(L: Limb[], ground: (x: number, y: number) => number = () => 0): { gap: number; feet: Vector3[] } { const f = L.filter(l => l.a.does === 'bear').map(l => l.joints[l.joints.length - 1]!); return { gap: Math.max(...f.map(p => p[2] - ground(p[0], p[1]))), feet: f }; }
void dot; void mad; void where;
