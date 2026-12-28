import { TAU, type Vector3, add, clamp, cross, dot, len, mad, mix, rot, sat, scale, smooth, sub, unit } from '../plans/kit';
import { type Form, type Reach, hipOf } from './form';

export interface Chain { reach: number; copy: number; row: number;   side: number; az: number; u: number;   p: Vector3[];   x: Vector3[];   l: number[] }
export interface Skel { spine: Vector3[]; up: Vector3[]; chains: Chain[]; hip: number }
type Radians = number;
type UnitShare = number;
export interface Ask {
  at?: Vector3;
  turn?: [yawRad: Radians, pitchRad: Radians, rollRad: Radians];
  bend?: number;
  curl?: UnitShare;
  wave?: (u: number) => number;
  foot?: (i: number, c: Chain) => Vector3 | undefined;
  graze?: UnitShare | ((i: number) => UnitShare);
  look?: (i: number) => [bearingRad: Radians, heightRad: Radians];
  mouth?: (i: number) => Vector3 | undefined;
  gape?: number;
  stroke?: (i: number) => [rootRad: Radians, tipRad: Radians, sweepRad: Radians];
  lag?: (i: number, s: number) => [number, number];
  fold?: UnitShare;
}
const cr = (g: number[], u: number): number => { const n = g.length - 1, x = sat(u) * n, i = Math.min(n - 1, Math.floor(x)), f = x - i, a = g[Math.max(0, i - 1)]!, p = g[i]!, q = g[i + 1]!, d = g[Math.min(n, i + 2)]!; return 0.5 * (2 * p + (q - a) * f + (2 * a - 5 * p + 4 * q - d) * f * f + (3 * p - a - 3 * q + d) * f * f * f); };
export const girth = (f: Form, u: number): number => Math.max(0.012, cr(f.core.girth, u));
export const SPINE = 12;
function lean(l: Reach): number[] { const n = l.segs, s = l.splay > 0.42 ? 1 : 0, zig = n === 2 ? [1, -1.0] : n === 3 ? [1, -1.05, 0.62] : n === 4 ? [1, -1.0, 0.85, -0.55] : Array.from({ length: n }, (_, i) => Math.cos(Math.PI * i / (n - 1))), arch = Array.from({ length: n }, (_, i) => mix(1.25, -0.85, i / (n - 1)) * (i === 0 ? 1 : 0.8)); return zig.map((z, i) => (s ? arch[i]! : z * l.way)); }
export const pieces = (l: Reach): number[] => { if (l.segs > 5) return Array(l.segs).fill(l.L / l.segs); const rest = (1 - l.upper) / (l.segs - 1), o = [l.upper]; for (let i = 1; i < l.segs; i++) o.push(rest * (l.segs > 2 ? 1 + 0.22 * ((l.segs - 1) / 2 - i + 0.5) : 1)); const s = o.reduce((a, b) => a + b, 0); return o.map(v => v * l.L / s); };
export function limb(a: Vector3, b: Vector3, l: number[], w: number[], pole: Vector3): { p: Vector3[]; x: Vector3 } {
  const d = sub(b, a), D0 = len(d), L = l.reduce((s, v) => s + v, 0), D = Math.min(D0, L * 0.998), e = unit(d), x = unit(mad(pole, e, -dot(pole, e))); let lo = 0, hi = 2.4;
  const at = (k: number): [number, number] => { let c = 0, s = 0; for (let i = 0; i < l.length; i++) { c += l[i]! * Math.cos(k * w[i]!); s += l[i]! * Math.sin(k * w[i]!); } return [c, s]; };
  for (let i = 0; i < 26; i++) { const m = (lo + hi) / 2, [c, s] = at(m); if (Math.hypot(c, s) > D) lo = m; else hi = m; } const k = (lo + hi) / 2, [c, s] = at(k), t = Math.atan2(s, c), p: Vector3[] = [a]; for (let i = 0; i < l.length; i++) { const q = k * w[i]! - t; p.push(mad(mad(p[i]!, e, l[i]! * Math.cos(q)), x, l[i]! * Math.sin(q))); } if (D0 > L) for (let i = 1; i < p.length; i++) p[i] = mad(a, sub(p[i]!, a), D0 / len(sub(p[p.length - 1]!, a))); return { p, x };
}
function meet(p: Vector3[], l: number[], goal: Vector3, n = 14): Vector3[] { const a = p[0]!, q = p.map(v => [...v] as Vector3), m = q.length - 1; for (let k = 0; k < n; k++) { q[m] = goal; for (let i = m - 1; i >= 0; i--) q[i] = mad(q[i + 1]!, unit(sub(q[i]!, q[i + 1]!)), l[i]!); q[0] = a; for (let i = 1; i <= m; i++) q[i] = mad(q[i - 1]!, unit(sub(q[i]!, q[i - 1]!)), l[i - 1]!); } return q; }
export const faceLen = (f: Form, h: number): number => h * (0.62 + 0.62 * f.face.snout);
export function stand(f: Form, o: Ask = {}): Skel {
  const c = f.core, ring = c.radial > 1, legs = f.reach.filter(l => l.load > 0.5), hip0 = hipOf(f), at = o.at ?? [0, 0, 0], [yaw, pitch, roll] = o.turn ?? [0, 0, 0], curl = o.curl ?? 0, rowDrop = legs.length ? girth(f, legs[0]!.from) * c.deep * 0.35 : 0, hip = legs.length ? hip0 + rowDrop : 0.0; const spine: Vector3[] = [], up: Vector3[] = [];
  const spin = (p: Vector3): Vector3 => { let q: Vector3 = [p[0], p[1], p[2] - hip]; q = rot(q, [1, 0, 0], roll); q = rot(q, [0, 1, 0], -pitch); q = rot(q, [0, 0, 1], yaw); return [q[0] + at[0], q[1] + at[1], q[2] + hip + at[2]]; }, turnv = (v: Vector3): Vector3 => rot(rot(rot(v, [1, 0, 0], roll), [0, 1, 0], -pitch), [0, 0, 1], yaw);
  if (ring) { const h = girth(f, 0.4) * c.deep; for (let i = 0; i <= SPINE; i++) { spine.push(spin([0, 0, hip + h * (i / SPINE - 0.5) * 0.8])); up.push(turnv([1, 0, 0])); } }
  else { let x = 0.5, z = 0, a0 = 0; const pts: [number, number, number][] = []; for (let i = 0; i <= SPINE; i++) { const u = i / SPINE; const y = (o.wave?.(u) ?? 0) + (o.bend ?? 0) * (u - 0.5) ** 2 * 0.9; const flat: [number, number] = [0.5 - u, c.pitch * (0.5 - u) + c.arch * (0.25 - (u - 0.5) ** 2) * 4 * 0.28]; if (curl > 0) { const ang = curl * (u - 0.5) * TAU * 0.93, R = 1 / (TAU * 0.93 * Math.max(curl, 0.02)); x = mix(flat[0], -R * Math.sin(ang), smooth(0, 0.35, curl)); z = mix(flat[1], R * (Math.cos(ang) - 1), smooth(0, 0.35, curl)); a0 = ang * smooth(0, 0.35, curl); } else { x = flat[0]; z = flat[1]; } pts.push([x, y * (1 - curl), z]); up.push(turnv([-Math.sin(a0), 0, Math.cos(a0)])); } for (const p of pts) spine.push(spin([p[0], p[1], hip + p[2]])); }
  const along = (u: number): { p: Vector3; t: Vector3; up: Vector3 } => { if (ring) return { p: spine[SPINE / 2]!, t: turnv([1, 0, 0]), up: turnv([0, 0, 1]) }; const v = sat(u) * SPINE, i = Math.min(SPINE - 1, Math.floor(v)), g = v - i, a = spine[i]!, b = spine[i + 1]!; return { p: mad(a, sub(b, a), g), t: unit(sub(a, b)), up: unit(add(scale(up[i]!, 1 - g), scale(up[i + 1]!, g))) }; };
  const chains: Chain[] = []; f.reach.forEach((l, ri) => { for (let row = 0; row < l.rows; row++) for (let k = 0; k < l.n; k++) {
    const u = l.rows > 1 ? mix(l.from, l.to, row / (l.rows - 1)) : l.from, B = along(u), w = girth(f, ring ? 0.4 : u), index = chains.length, loose = l.load <= 0.5, trio = l.n > 2 && !ring; let side = 0, az = 0, out: Vector3, root: Vector3; const el = l.rise * Math.PI / 2;
    if (ring && l.n > 1) { az = TAU * k / l.n + (l.load > 0.5 ? 0 : Math.PI / l.n); out = turnv([Math.cos(az), Math.sin(az), 0]); root = f.ways.bag ? mad(mad(B.p, out, 0.05), B.up, -(w * c.deep + 0.05)) : mad(mad(B.p, out, w * 0.62), B.up, w * c.deep * 0.55 * Math.sin(el)); }
    else if (ring) { out = B.t; root = mad(B.p, B.up, w * c.deep * 0.42); } else { const left = cross(B.up, B.t); side = l.n === 1 ? 0 : l.n === 2 ? (k ? -1 : 1) : 1 - 2 * k / (l.n - 1); az = side * Math.PI / 2; const cy = l.n === 1 ? 0 : side * Math.cos(el); out = scale(left, side || 0); root = mad(mad(B.p, left, w * 0.66 * cy), B.up, w * c.deep * 0.66 * Math.sin(el)); if (l.n === 1) out = B.t; if (f.ways.bag && loose && !l.head && l.web < 0.5 && l.n > 1) { const mid = along(0.5); root = mad(mad(mad(mid.p, mid.up, -(girth(f, 0.5) * c.deep + 0.055)), mid.t, 0.10 - 0.22 * (l.rows > 1 ? row / (l.rows - 1) : 0.5)), left, 0.035 * side); } }
    const l0 = pieces(l); let p: Vector3[], x: Vector3[];
    if (!loose) {
      const rest = restFoot(f, l, u, row, side, az, ring), foot = o.foot?.(index, { reach: ri, copy: k, row, side, az, u, p: [], x: [], l: l0 }) ?? rest.foot, L = l0.map(v => v * rest.long), pole = l.splay > 0.42 ? unit(add(scale(ring ? out : scale(out, 1), 0.35), scale(B.up, 1))) : unit(add(scale(ring ? out : B.t, 1), scale(out, ring ? 0 : l.splay * 0.8))), g = limb(root, foot, L, lean(l), pole); p = g.p; x = L.map(() => g.x); l0.forEach((_, i) => { l0[i] = L[i]!; });
      if (curl > 0) { const t = smooth(0.15, 0.7, curl), tuck: Vector3 = mad(mad(root, B.up, -w * 0.9), B.t, 0.1 * l.L); p = p.map((q, i) => { const s = i / l.segs, r = mad(mad(root, sub(tuck, root), Math.sin(s * Math.PI) * 0.8), B.t, 0.25 * w * Math.sin(s * 5)); return mad(q, sub(r, q), t); }); }
    } else if (l.web > 0.5) {
      const [a, b, fold] = o.stroke?.(index) ?? [l.carry, l.hang, 0], fw = B.t; p = [root]; x = []; for (let i = 0; i < l.segs; i++) { const s = i / (l.segs - 1), el2 = mix(a, b, s), sw = mix([0.34, -0.10, -0.30][Math.min(2, i)]!, [-0.4, 2.55, -2.75][Math.min(2, i)]!, fold), flat = unit(add(scale(out, Math.cos(sw) || 1e-3), scale(fw, Math.sin(sw)))), d = unit(add(scale(flat, Math.cos(el2)), scale(B.up, Math.sin(el2)))); p.push(mad(p[i]!, d, l0[i]!)); x.push(unit(mad(fw, d, -dot(fw, d)))); }
    } else {
      const dirAt = (s: number): Vector3 => { const [sy, sz] = o.lag?.(index, s) ?? [0, 0], e2 = mix(l.carry, l.hang, l.head ? smooth(0.25, 1.1, s) : s) + sz, spread = l.n > 1 && !ring ? side * (0.25 + l.splay * (1 - 0.7 * s)) : 0, base = l.rise > 1 ? B.up : ring && l.n > 1 ? out : l.from > 0.9 && !ring ? scale(B.t, -1) : B.t, sd = cross(B.up, base), a = spread * (trio ? 1.4 : 1) + sy, h = unit(add(scale(base, Math.cos(a)), scale(l.n > 1 && !ring && l.from <= 0.9 ? cross(B.up, B.t) : sd, Math.sin(a)))); return unit(add(scale(h, Math.cos(e2)), scale(B.up, Math.sin(e2)))); };
      p = [root]; for (let i = 0; i < l.segs; i++) p.push(mad(p[i]!, dirAt((i + 0.5) / l.segs), l0[i]!));
      if (curl > 0.02 && !ring) {
        const m: Vector3 = [0, 0, 0]; for (const q of spine) for (let i = 0; i < 3; i++) m[i]! += q[i]! / spine.length; const ax = unit(cross(B.t, B.up)), r0 = Math.max(0.012, len(sub(root, m)) - w * c.deep * 0.35), a0 = l.from > 0.5 ? 1 : -1, x0 = unit(sub(root, m)), t0 = smooth(0.1, 0.8, curl); let ang = 0; for (let i = 1; i <= l.segs; i++) { const s = i / l.segs, r = r0 * (1 - 0.72 * smooth(0, 0.9, s)); ang += l0[i - 1]! / Math.max(0.02, r) * 0.8; const g = mad(mad(m, rot(x0, ax, a0 * Math.min(ang, 5)), r), ax, side * 0.3 * w); p[i] = mad(p[i]!, sub(g, p[i]!), t0); } for (let i = 1; i <= l.segs; i++) p[i] = mad(p[i - 1]!, unit(sub(p[i]!, p[i - 1]!)), l0[i - 1]!); }
      if (l.head && curl > 0.5) { const fl = faceLen(f, l.head); p.push(mad(p[l.segs]!, unit(sub(p[l.segs]!, p[l.segs - 1]!)), fl)); l0.push(fl); } else if (l.head) { const fl = faceLen(f, l.head), gz = typeof o.graze === 'function' ? o.graze(index) : o.graze ?? 0, [ly, lz] = o.look?.(index) ?? [0, 0], goal = o.mouth?.(index); let fd: Vector3 = unit(add(add(scale(unit([B.t[0], B.t[1], 0]), 1), scale(cross([0, 0, 1], B.t), (l.n > 1 ? side * 0.35 : 0) + Math.tan(clamp(ly, -1.3, 1.3)))), scale([0, 0, 1], -0.30 + lz))); let tip = p[l.segs]!; const free = mad(tip, cross([0, 0, 1], B.t), 0.35 * l.L * Math.sin(ly) * 0.8);
        if (goal || gz > 0) { const G: Vector3 = goal ?? [root[0] + 0.30 * l.L + 0.1 * side, root[1] + side * 0.4 * l.L + 0.25 * l.L * ly, (o.at?.[2] ?? 0) * 0 + 0.012], fd2 = goal ? unit(add(unit(sub(goal, root)), scale(fd, 0.5))) : unit([0.62 * B.t[0], 0.62 * B.t[1], -0.85]), t = goal ? 1 : gz; fd = unit(add(scale(fd, 1 - t), scale(fd2, t))); tip = mad(free, sub(mad(G, fd, -fl), free), smooth(0, 1, t)); } else tip = free; const lo = root[2] - 0.96 * l.L; void lo; const R = sub(tip, root), lr = len(R); if (lr > 0.985 * l.L) tip = mad(root, R, 0.985 * l.L / lr); p = meet(p, l0, tip); p.push(mad(p[l.segs]!, fd, fl)); l0.push(fl); }
      x = []; let v: Vector3 = B.up; for (let i = 0; i + 1 < p.length; i++) { const d = unit(sub(p[i + 1]!, p[i]!)); if (Math.abs(dot(v, d)) > 0.995) v = B.t; v = unit(mad(v, d, -dot(v, d))); if (l.head && i === p.length - 2) v = unit(mad([0, 0, 1], d, -d[2])); x.push(v); }
    }
    chains.push({ reach: ri, copy: k, row, side, az, u, p, x, l: l0 }); } }); return { spine, up, chains, hip };
}
export function restFoot(f: Form, l: Reach, u: number, row: number, side: number, az: number, ring: boolean): { foot: Vector3; long: number } {
  const c = f.core, w = girth(f, ring ? 0.4 : u), h0 = hipOf(f), z = ring ? 0 : c.pitch * (0.5 - u) + c.arch * (0.25 - (u - 0.5) ** 2) * 1.12, long = clamp((h0 + z) / Math.max(0.02, h0), 0.55, 1.7), reachOut = l.L * long * mix(0.02, 0.62, sat(l.splay)); if (ring) return { foot: [(w * 0.62 + reachOut) * Math.cos(az), (w * 0.62 + reachOut) * Math.sin(az), 0], long }; const lead = (l.rows > 1 ? row / (l.rows - 1) - 0.5 : 0) * -0.10 * l.L * (l.splay > 0.42 ? 3 : 1); return { foot: [0.5 - u + lead + (f.ways.hop ? 0.10 : 0), side * (w * 0.62 + reachOut), 0], long }; }
export interface Frame { o: Vector3; z: Vector3; x: Vector3; y: Vector3; l: number }
export function frames(s: Skel): { b: Frame[]; of: number[] } { const b: Frame[] = [], of: number[] = [], put = (a: Vector3, e: Vector3, x0: Vector3) => { const d = sub(e, a), l = len(d), z = l > 1e-9 ? scale(d, 1 / l) : [0, 0, 1] as Vector3, x = unit(mad(x0, z, -dot(x0, z))); b.push({ o: a, z, x, y: cross(z, x), l }); }; for (let i = 0; i < SPINE; i++) put(s.spine[i]!, s.spine[i + 1]!, s.up[i]!); for (const c of s.chains) { of.push(b.length); for (let i = 0; i + 1 < c.p.length; i++) put(c.p[i]!, c.p[i + 1]!, c.x[i]!); } return { b, of }; }
