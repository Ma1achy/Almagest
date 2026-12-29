/** The two films of the relativity study that no still scene shows (films.py: journey, ftl_plan, keyed), as laws of the clock: a whole fall, slowed more and more toward its end while the eye looks round, and a rocket whose speed gives way to a bubble's. */
import { rMinus } from './fall';
import { warpRay } from './flight';
import type { V3 } from './path';
import type { Bent } from './scene';

type Fallen = Extract<Bent, { kind: 'fall' }>;
/** Radius, degrees from the hole round with the spin, degrees up, width of the picture in degrees. */
const ROUND = [[40, 0, 0, 62], [8, 0, 0, 84], [2.6, 12, 0, 100], [1.9, 30, 0, 104], [1.1, 92, 4, 104], [.62, 178, 10, 104], [.40, 182, 6, 104], [.2, 262, 0, 104], [.085, 316, 0, 106], [.045, 306, 0, 106], [.024, 275, 0, 104], [.016, 274, 0, 104]] as const;
const SPIN = [[40, 0, 0, 62], [8, 0, 0, 84], [2.4, 14, 0, 100], [1.45, 40, 0, 104], [1.05, 95, 4, 104], [.80, 178, 14, 104], [.70, 184, 12, 104], [.62, 262, 4, 104], [.585, 312, 0, 106], [.574, 318, 0, 106], [.568, 286, 0, 104], [.5665, 282, 0, 104]] as const;
const FROM = 40, TRIP_S = 32, clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b), smooth = (x: number) => { const t = clamp(x, 0, 1); return t * t * t * (t * (6 * t - 15) + 10); };
/** A smooth curve through values at keys: a monotone cubic, so it never overshoots. */
export function keyed(x: number, k: readonly number[], v: readonly number[]): number {
  const s = k.slice(1).map((q, i) => (v[i + 1]! - v[i]!) / (q - k[i]!)), m = [0, ...s.slice(1).map((b, i) => { const a = s[i]!; return a * b > 0 ? 2 * a * b / (a + b) : 0; }), 0];
  let i = k.findIndex(q => q >= x) - 1; if (i === -2) i = k.length - 2; i = clamp(i, 0, k.length - 2); const h = k[i + 1]! - k[i]!, t = clamp((x - k[i]!) / h, 0, 1);
  return v[i]! * (1 + 2 * t) * (1 - t) ** 2 + h * m[i]! * t * (1 - t) ** 2 + v[i + 1]! * t * t * (3 - 2 * t) + h * m[i + 1]! * t * t * (t - 1);
}
/** Seconds of the film of a fall. */
export const fallLasts = (b: Fallen) => b.gas ? 28 : 44;
/** Where the falling eye is so many seconds into the film, which way it looks and how wide the picture is. Even steps of the clock are even steps in ln(r - r of the end). */
export function fallFilm(b: Fallen, after: number): { r: number; toward: V3 } {
  const keys = b.spin ? SPIN : ROUND, off = b.spin ? rMinus(b.spin) : 0, end = (b.spin ? off + .0025 : .016) * 1.0001, r = off + (FROM - off) * ((end - off) / (FROM - off)) ** clamp(after / fallLasts(b), 0, 1), lk = keys.map(k => -Math.log(Math.max(k[0] - off, 1e-9))), at = (j: 1 | 2 | 3) => keyed(-Math.log(r - off), lk, keys.map(k => k[j]));
  return { r, toward: [at(1), at(2), at(3)] };
}
/** The rocket's speed and the bubble's, light's 1, so many seconds into the trip: a rocket to .9; what its motion does slides off; a bubble grows round the plain view to ten times light; then its effects slide off too, while the ship keeps its speed. */
export function tripSpeeds(after: number): { rocket: number; bubble: number } {
  const u = after / TRIP_S, s = (a: number, b: number) => smooth((u - a) / (b - a));
  if (u < .2) return { rocket: .9 * s(0, .2), bubble: 0 }; if (u < .28) return { rocket: .9 * (1 - s(.2, .28)), bubble: 0 };
  return { rocket: 0, bubble: u < .84 ? 10 * smooth((u - .28) / .56) ** 1.6 : 10 * (1 - s(.84, .97)) };
}
/** What is drawn now of a trip that plays: a flight, or a bubble. */
export function played(b: Bent, after: number): Bent {
  if (b.kind !== 'warp' || !b.trip) return b; const { rocket, bubble } = tripSpeeds(after);
  return bubble > 1e-6 ? { ...b, speed: bubble } : { kind: 'flight', beta: b.way.map(x => x * rocket || 0) as V3 };
}
// ---- the bubble at any speed up to ten: tables at 41 speeds, made once in a worker, and straight lines between them
export const SPEEDS = 41, ANGLES = 256; export const speedOf = (k: number) => 10 * (k / (SPEEDS - 1)) ** 1.6;
/** Of one speed: the angle from the way of flight past which nothing arrives (pi: all does), then the angles on the sky for even steps up to it. */
export function bubbleRow(v: number): Float32Array<ArrayBuffer> {
  const ray = (a: number) => { const q = warpRay([Math.cos(a), Math.sin(a), 0], v); return q.g < 1e-3 ? null : Math.atan2(q.dir[1], q.dir[0]); }, out = new Float32Array(1 + ANGLES); let cap = Math.PI;
  if (v > .999) { let lo = Math.PI / 2, hi = Math.PI; for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2; if (ray(m) === null) hi = m; else lo = m; } cap = lo; }
  out[0] = cap; let last = 0; for (let i = 0; i < ANGLES; i++) out[1 + i] = last = v ? ray(cap * i / (ANGLES - 1)) ?? last : cap * i / (ANGLES - 1); return out;
}
/** Table of round.wgsl at this speed: angle on the sky and g, which is 1 + v cos of that angle. */
export function bubbleTable(rows: readonly Float32Array[], v: number, n = 1024): Float32Array<ArrayBuffer> {
  const x = (clamp(v, 0, 10) / 10) ** (1 / 1.6) * (SPEEDS - 1), k = Math.min(Math.floor(x), SPEEDS - 2), f = (v - speedOf(k)) / (speedOf(k + 1) - speedOf(k)), a = rows[k]!, b = rows[k + 1]!, cap = a[0]! * (1 - f) + b[0]! * f, out = new Float32Array(2 * n);
  for (let i = 0; i < n; i++) { const t = Math.PI * i / (n - 1) / cap; if (t > 1 + 1e-6) continue; const q = Math.min(t, 1) * (ANGLES - 1), j = Math.min(Math.floor(q), ANGLES - 2), g = q - j, at = (r: Float32Array) => r[1 + j]! * (1 - g) + r[2 + j]! * g, sky = at(a) * (1 - f) + at(b) * f, nu = 1 + v * Math.cos(sky); out[2 * i] = sky; out[2 * i + 1] = nu < 1e-3 ? 0 : nu; }
  return out;
}
