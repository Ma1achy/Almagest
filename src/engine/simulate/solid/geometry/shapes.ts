import type { Stuff } from '../../../../core/physics/matter/types';
import { add, along, aside, clamp, dot, len, mul, sub, type Turn, type Vector3 } from './vec';

export interface Kind { what: string;   grip?: number;  stuff?: Stuff }
export interface Ball extends Kind { form: 'ball'; c: Vector3; r: number }
export interface Cone extends Kind { form: 'cone'; a: Vector3; b: Vector3; ra: number; rb: number }
export interface Box extends Kind { form: 'box'; c: Vector3; turn: Turn; half: Vector3 }
export interface Egg extends Kind { form: 'egg'; c: Vector3; turn: Turn; half: Vector3 }
export type Shape = Ball | Cone | Box | Egg;

export function boundOf(s: Shape): { c: Vector3; r: number } {
  switch (s.form) {
    case 'ball': return { c: s.c, r: s.r };
    case 'cone': return { c: mul(add(s.a, s.b), 0.5), r: len(sub(s.a, s.b)) / 2 + Math.max(s.ra, s.rb) };
    case 'box': return { c: s.c, r: len(s.half) };
    case 'egg': return { c: s.c, r: Math.max(...s.half) };
  }
}

export const out: Vector3 = [0, 0, 1];
const give = (x: number, y: number, z: number, l: number) => { out[0] = x / l; out[1] = y / l; out[2] = z / l; };

export function gap(s: Shape, p: Vector3): number {
  switch (s.form) {
    case 'ball': return fromBall(p, s.c, s.r);
    case 'cone': {
      const u = sub(s.b, s.a), l = len(u), q = sub(p, s.a);
      if (l < 1e-9) return fromBall(p, s.a, Math.max(s.ra, s.rb));
      const y = dot(q, u) / l, x = Math.sqrt(Math.max(dot(q, q) - y * y, 0)), k = clamp((s.ra - s.rb) / l, -0.999, 0.999), t = clamp((y - x * k / Math.sqrt(1 - k * k)) / l, 0, 1);
      return fromBall(p, along(s.a, u, t), s.ra + (s.rb - s.ra) * t);
    }
    case 'box': {
      const d = sub(p, s.c), m = s.turn, h = s.half, x = dot(m[0], d), y = dot(m[1], d), z = dot(m[2], d), a = Math.abs(x) - h[0], b = Math.abs(y) - h[1], c = Math.abs(z) - h[2];
      const X = x < 0 ? -1 : 1, Y = y < 0 ? -1 : 1, Z = z < 0 ? -1 : 1;
      if (a <= 0 && b <= 0 && c <= 0) {
        const k = a >= b && a >= c ? 0 : b >= c ? 1 : 2, sign = k === 0 ? X : k === 1 ? Y : Z, r = m[k]!;
        out[0] = r[0] * sign; out[1] = r[1] * sign; out[2] = r[2] * sign;
        return Math.max(a, b, c);
      }
      return turned(m, X * Math.max(a, 0), Y * Math.max(b, 0), Z * Math.max(c, 0));
    }
    case 'egg': return fromEgg(s, p);
  }
}
function fromBall(p: Vector3, c: Vector3, r: number): number {
  const x = p[0] - c[0], y = p[1] - c[1], z = p[2] - c[2], l = Math.sqrt(x * x + y * y + z * z);
  if (l > 1e-12) give(x, y, z, l); else give(0, 0, 1, 1);
  return l - r;
}
function turned(m: Turn, x: number, y: number, z: number): number {
  const l = Math.sqrt(x * x + y * y + z * z), k = l || 1;
  give(m[0][0] * x + m[1][0] * y + m[2][0] * z, m[0][1] * x + m[1][1] * y + m[2][1] * z, m[0][2] * x + m[1][2] * y + m[2][2] * z, k);
  return l;
}
function fromEgg(s: Egg, p: Vector3): number {
  const d = sub(p, s.c), m = s.turn, h = s.half, x = dot(m[0], d), y = dot(m[1], d), z = dot(m[2], d), A = h[0] * h[0], B = h[1] * h[1], C = h[2] * h[2];
  const least = Math.min(A, B, C), l = Math.sqrt(x * x + y * y + z * z), most = Math.max(h[0], h[1], h[2]);
  if (l < 1e-6 * most) { const k = A === least ? 0 : B === least ? 1 : 2; out[0] = m[k]![0]; out[1] = m[k]![1]; out[2] = m[k]![2]; return -Math.sqrt(least); }
  const f = (t: number) => { const a = h[0] * x / (A + t), b = h[1] * y / (B + t), c = h[2] * z / (C + t); return a * a + b * b + c * c - 1; };
  let lo = -least * (1 - 1e-9), hi = most * l;
  const inside = f(0) < 0;
  if (inside) hi = 0; else lo = 0;
  for (let n = 0; n < 48; n++) { const t = (lo + hi) / 2; if (f(t) > 0) lo = t; else hi = t; }
  const t = (lo + hi) / 2, X = x - A * x / (A + t), Y = y - B * y / (B + t), Z = z - C * z / (C + t), g = Math.sqrt(X * X + Y * Y + Z * Z);
  if (g > 1e-7 * most) { turned(m, X, Y, Z); if (inside) { out[0] = -out[0]; out[1] = -out[1]; out[2] = -out[2]; } return inside ? -g : g; }
  turned(m, x / A, y / B, z / C);
  return inside ? -g : g;
}

const GOLD = 0.6180339887498949;
export function gapLine(s: Shape, p: Vector3, up: Vector3, tall: number): number {
  if (!(tall > 0)) return gap(s, p);
  if (s.form === 'ball') return gap(s, along(p, up, clamp(dot(sub(s.c, p), up), 0, tall)));
  let a = 0, b = tall, x = b - GOLD * (b - a), y = a + GOLD * (b - a), f = gap(s, along(p, up, x)), g = gap(s, along(p, up, y));
  for (let n = 0; n < 26; n++) {
    if (f <= g) { b = y; y = x; g = f; x = b - GOLD * (b - a); f = gap(s, along(p, up, x)); }
    else { a = x; x = y; f = g; y = a + GOLD * (b - a); g = gap(s, along(p, up, y)); }
  }
  const m = (a + b) / 2, e = gap(s, p), h = gap(s, along(p, up, tall)), k = gap(s, along(p, up, m));
  if (e <= k && e <= h) return gap(s, p);
  if (h < k) return gap(s, along(p, up, tall));
  return gap(s, along(p, up, m));
}

export function upright(up: Vector3, ahead?: Vector3): Turn {
  let x = ahead ? along(ahead, up, -dot(ahead, up)) : aside(up);
  const l = len(x); x = l > 1e-9 ? mul(x, 1 / l) : aside(up);
  return [x, [up[1] * x[2] - up[2] * x[1], up[2] * x[0] - up[0] * x[2], up[0] * x[1] - up[1] * x[0]], [...up]];
}
