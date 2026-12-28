import { rungOf, RUNGS, LOW } from './table';
import type { BodyFrame } from '../../../engine/simulate/worlds/frame';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import type { Sphere } from '../../../engine/simulate/worlds/scene';

export function rungsFor(low: number, high: number, held: number, now?: { rung: number; each: number }): { rung: number; each: number } {
  const a = Math.floor(rungOf(low)), b = Math.min(Math.ceil(rungOf(high) + 1e-9), RUNGS - 1), each = Math.max(1, Math.ceil((b - a) / (held - 1)));
  if (now && now.each === each && now.rung <= a && now.rung + (held - 1) * each >= b) return now;

  return { rung: Math.max(0, Math.min(a - Math.floor(((held - 1) * each - (b - a)) / 2), RUNGS - 1 - (held - 1) * each)), each };
}
export function heights(f: Pick<BodyFrame, 'width' | 'height' | 'focal'>, pole: Vector3): [number, number] {
  let low = 1, high = 0, up = false, down = false;
  for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) {
    const x = (i / 8 - .5) * f.width / f.focal, y = (j / 8 - .5) * f.height / f.focal, c = (x * pole[0] + y * pole[1] - pole[2]) / Math.hypot(x, y, 1);
    if (c < 0) down = true; else up = true; low = Math.min(low, Math.abs(c)); high = Math.max(high, Math.abs(c));
  }
  return [up && down ? LOW : Math.max(low * .97, LOW), Math.min(Math.max(high * 1.03, 2 * LOW), 1)];
}
export function nearest(f: Pick<BodyFrame, 'width' | 'height' | 'focal'>, pole: Vector3, at: Vector3, from: number, to: number, under: number): { from: number; to: number; best: number; width: number } | null {
  const high = at[0] * pole[0] + at[1] * pole[1] + at[2] * pole[2]; let a = Infinity, b = -Infinity, best = 0, width = Infinity;
  for (let i = 0; i < 17; i++) for (let j = 0; j < 17; j++) {
    const d: Vector3 = [(i / 16 - .5) * f.width / f.focal, (j / 16 - .5) * f.height / f.focal, -1], down = d[0] * pole[0] + d[1] * pole[1] + d[2] * pole[2], t = -high / down; if (!(t > 0) || !Number.isFinite(t)) continue;
    const p: Vector3 = [at[0] + t * d[0], at[1] + t * d[1], at[2] + t * d[2]], r = Math.hypot(...p); if (r < from || r > to) continue;
    const l = Math.hypot(...d), out = (p[0] * d[0] + p[1] * d[1] + p[2] * d[2]) / r / l, mu = Math.max(Math.abs(down) / l, 1e-4), flat = Math.sqrt(Math.max(1 - mu * mu, 1e-12)), ra = out / flat, w = t * l / f.focal * Math.sqrt(Math.max((ra / mu) ** 2 + 1 - ra * ra, 0));
    if (w > under) continue; a = Math.min(a, r); b = Math.max(b, r); if (w < width) { width = w; best = r; }
  }
  return width < Infinity ? { from: a, to: b, best, width } : null;
}
export const dot = (a: Vector3, b: Vector3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (v: Vector3): Vector3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
export const across = (pole: Vector3): Vector3 => { const p = unit(pole), a: Vector3 = Math.abs(p[0]) < .9 ? [1, 0, 0] : [0, 1, 0], k = dot(a, p); return unit([a[0] - k * p[0], a[1] - k * p[1], a[2] - k * p[2]]); };
export const orbitS = (s: Sphere, r: number) => 2 * Math.PI * Math.sqrt(r ** 3 * s.radiusM / (s.gravity ?? 9.8));
