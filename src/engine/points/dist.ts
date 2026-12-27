/**
 * Distance, one format for everything that is drawn: twin of dist.wgsl, where the format is written down. Every step is rounded to 32 bits, as on a
 * graphics chip, so what these functions lose is what the shader loses, but for the last digit of a chip's log2 and exp2.
 */
const f = Math.fround;
export type V3 = readonly [number, number, number];

/** x, the distance past the near end, at place u (0 near, 1 far) is u p / (1 - c u). Any unit, the same for all. */
export interface DistScale { near: number; p: number; c: number }
/** Lengths past the scale's near end; below 0: there is none. */
export interface DistSoft { light: number; dust: number; lo: number; hi: number; nebula: boolean }

export const DIST_LIGHT = 2046, DIST_DUST = 1022, DIST_FAR = f(1e30);
/** Floats a scale takes in a uniform or a storage row. */
export const DIST_SCALE_FLOATS = 4;

/** What a hard store keeps: metres from the eye, or 0 for a miss, for what is behind the eye and for what is no number. */
export const distHard = (t: number): number => { const x = f(t); return x > 0 && x < DIST_FAR ? x : 0; };
export const distNearer = (a: number, b: number): number => { const m = Math.min(a, b); return m > 0 ? m : Math.max(a, b); };
export const distBefore = (a: number, b: number): boolean => a > 0 && (b <= 0 || a < b);
export const distIn = (t: number, metresPerUnit: number): number => f(f(t) / f(metresPerUnit));
export const distToDepth = (t: number, nearPlane: number, slant: number): number => t > 0 ? f(f(f(nearPlane) / Math.max(f(t), f(1e-30))) * f(slant)) : 0;
export const distFromDepth = (z: number, nearPlane: number, slant: number): number => z > 0 ? f(f(f(nearPlane) / Math.max(f(z), f(1e-37))) * f(slant)) : 0;
export function distHardMove(d: V3, t: number, step: V3): { d: V3; t: number } {
  if (t <= 0) return { d, t: 0 };
  const q = d.map((x, i) => f(f(f(x) * f(t)) - f(step[i]!))), most = Math.max(...q.map(Math.abs));
  if (most <= 0) return { d, t: 0 };
  const n = q.map(x => f(x / most)), l = f(Math.sqrt(f(f(f(n[0]! * n[0]!) + f(n[1]! * n[1]!)) + f(n[2]! * n[2]!))));
  return { d: n.map(x => f(x / l)) as unknown as V3, t: f(most * l) };
}

/** Even in 1 / distance from `near` on, `depth` deep (Infinity: without end). Made in 64 bits, for the uniform. */
export function distScale(near: number, depth: number): DistScale {
  if (!(near > 0 && near < Infinity && depth > 0)) throw new RangeError(`a distance scale from ${near} on, ${depth} deep: both must be above 0`);
  const c = depth === Infinity ? 1 : depth / (near + depth);
  return { near: f(near), p: f(near * c), c: f(c) };
}
/** Even in x; the eye may be at the near end. */
export function distScaleEven(near: number, depth: number): DistScale {
  if (!(near >= 0 && depth > 0 && near + depth < Infinity)) throw new RangeError(`an even distance scale from ${near} on, ${depth} deep: it needs a depth and an end`);
  return { near: f(near), p: f(depth), c: 0 };
}
export function writeDistScale(out: Float32Array, at: number, s: DistScale): void { out.set([s.near, s.p, s.c, 0], at); }
export function distU(s: DistScale, x: number): number { x = f(x); return !(x > 0) ? 0 : x >= DIST_FAR ? 1 : Math.min(f(x / f(s.p + f(s.c * x))), 1); }
export function distX(s: DistScale, u: number): number { const r = f(1 - f(s.c * f(u))); return r <= 0 ? DIST_FAR : f(f(f(u) * s.p) / r); }
export function distInverse(s: DistScale, u: number): number { const r = f(1 - f(s.c * f(u))); return f(Math.max(r, 0) / Math.max(f(f(s.near * r) + f(f(u) * s.p)), f(1e-37))); }
export function distFits(s: DistScale, x: number): boolean { x = f(x); return x >= 0 && (x >= DIST_FAR ? s.c >= 1 : x <= f(f(s.p + f(s.c * x)) * f(1.000001))); }
export const distPlace = (s: DistScale, x: number, steps: number): number => 1 + Math.floor(f(f(f(1 - distU(s, x)) * steps) + 0.5));
const placeU = (q: number, steps: number): number => f(1 - f((q - 1) / steps));

const reach = (du: number): number => du > f(1e-5) ? Math.min(31, Math.max(1, Math.ceil(f(f(31 + f(3 * f(Math.log2(f(du + f(0.5 / DIST_DUST)))))) - f(1e-4))))) : 0;
const reachU = (k: number): number => k > 0 ? f(2 ** f(f(k - 31) / 3)) : 0;
export function distPack(s: DistScale, v: DistSoft): number {
  let w = 0;
  if (v.light >= 0) w = distPlace(s, v.light, DIST_LIGHT) | (v.nebula ? 0x200000 : 0);
  if (v.dust >= 0) { const m = distU(s, v.dust); w |= distPlace(s, v.dust, DIST_DUST) << 11 | reach(f(m - distU(s, v.lo))) << 22 | reach(f(distU(s, v.hi) - m)) << 27; }
  return w >>> 0;
}
export function distUnpack(s: DistScale, w: number): DistSoft {
  const v: DistSoft = { light: -1, dust: -1, lo: -1, hi: -1, nebula: (w & 0x200000) !== 0 }, l = w & 0x7ff, q = w >>> 11 & 0x3ff;
  if (l) v.light = distX(s, placeU(l, DIST_LIGHT));
  if (q) { const m = placeU(q, DIST_DUST); v.dust = distX(s, m); v.lo = distX(s, Math.max(f(m - reachU(w >>> 22 & 31)), 0)); v.hi = distX(s, Math.min(f(m + reachU(w >>> 27)), 1)); }
  return v;
}
export const distEmpty = (w: number): boolean => (w & 0x1fffff) === 0;
export function distRank(w: number): number { const l = w & 0x7ff, q = w >>> 11 & 0x3ff; return l ? 2 * (2047 - l) : q ? 4 * (1023 - q) : 0xffff; }
export function distShown(s: DistScale, w: number): number { const v = distUnpack(s, w); return v.light >= 0 ? v.light : v.dust; }
export const distAhead = (a: DistScale, xa: number, b: DistScale, xb: number): number => f(f(a.near - b.near) + f(f(xa) - f(xb)));
export function distMove(old: DistScale, w: number, next: DistScale, now: number): number {
  if (distEmpty(w)) return 0;
  const v = distUnpack(old, w), by = f(f(now) - distShown(old, w)), on = (x: number) => Math.max(f(x + by), 0);
  return distPack(next, { light: v.light >= 0 ? on(v.light) : -1, dust: v.dust >= 0 ? on(v.dust) : -1, lo: on(v.lo), hi: on(v.hi), nebula: v.nebula });
}
export const distShare = (v: DistSoft, x: number): number => v.dust < 0 ? 0 : v.hi <= v.lo ? +(x > v.dust) : Math.min(1, Math.max(0, f(f(x - v.lo) / f(v.hi - v.lo))));

/** The most that packing and reading may move x by: half a step, which is longer the farther x lies, and what 32 bits add. In the unit of x; without bound in an open scale's last step. */
export function distError(s: DistScale, x: number, steps: number): number {
  const at = (v: number) => v >= 1 && s.c >= 1 ? Infinity : v * s.p / (1 - s.c * v), u = x / (s.p + s.c * x), half = 0.5 / steps + 2e-7;
  return Math.max(at(Math.min(1, u + half)) - x, x - at(Math.max(0, u - half))) + 3e-7 * x;
}
