import type { World, Visitor, Wish } from './visitor';
import { len, type Vector3, cross, add, mul, dot, unit, clamp, flat, carry } from './geometry/vec';
import { cos, sin } from '../../../core/math/det';

export const upOf = (s: Visitor, eye = s.eye): Vector3 => s.plumb ?? unit(eye);
export function plumbed(w: World, s: Visitor): void {
  const there = w.space.contents.relief.plumb?.(unit(s.eye));
  if (there) s.plumb = there.up;
}
export const near = (w: World, s: Visitor) => len(s.eye) < 1.3 * w.space.contents.relief.radiusM;
const turned = (v: Vector3, k: Vector3, a: number): Vector3 => { const c = cos(a), t = sin(a), x = cross(k, v);
return add(add(mul(v, c), mul(x, t)), mul(k, dot(k, v) * (1 - c))); };
export function look(w: World, s: Visitor, wish: Wish, up: Vector3): void {
  if (wish.turn) { const k = near(w, s) ? up : s.top; s.ahead = turned(s.ahead, k, -wish.turn); s.top = turned(s.top, k, -wish.turn); }
  if (wish.tilt) {
    const side = unit(cross(s.ahead, s.top)); let a = wish.tilt;
    if (near(w, s)) {
      const c = clamp(dot(s.ahead, up), -1, 1), to = dot(turned(s.ahead, side, a), up);
      if (Math.abs(to) > 0.9998 && Math.abs(to) > Math.abs(c) || dot(turned(s.top, side, a), up) < 0.02) a = 0;
    }
    s.ahead = turned(s.ahead, side, a); s.top = turned(s.top, side, a);
  }
  if (near(w, s)) {
    const f = flat(up, s.ahead), l = len(f);
    if (l > 0.01) { const t = mul(f, 1 / l), c = dot(t, s.top);
    s.top = c > 0.999999 || s.mode === 'walk' && c > 0.9 ? t : unit(add(s.top, mul(t, c < -0.9 ? 0.05 : 0.02))); }
  }
  s.ahead = unit(s.ahead); s.top = unit(flat(s.top, s.ahead));
}
export function turnWith(w: World, s: Visitor, was: Vector3): void {
  if (!near(w, s)) return;
  plumbed(w, s);
  const up = upOf(s); s.ahead = unit(carry(s.ahead, was, up)); s.top = unit(flat(carry(s.top, was, up), s.ahead)); s.v = carry(s.v, was, up);
}
export function wishWay(s: Visitor, wish: Wish, up: Vector3): Vector3 {
  const side = unit(cross(s.ahead, s.top)), f = unit(cross(up, side)), v = add(mul(f, wish.ahead), mul(side, wish.aside)), l = len(v);
  return l > 1 ? mul(v, 1 / l) : v;
}
