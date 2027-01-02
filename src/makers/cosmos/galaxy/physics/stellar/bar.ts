import { once } from '../../../../../core/memory/once';
import * as det from '../../../../../core/math/det';
import { BAR_C, BAR_K, BAR_N, BAR_THIN, LENS_C, LENS_LENGTH, LENS_SHARE, barShape, lensAxis } from './bar.twin';

export const barRelative = (u: number, v: number, q: number) => barShape(u, v, q) / barShape(0, 0, q);

// source: Gadotti (2011), decompositions give bars about a tenth of a galaxy's light and a fifth in the strongest; with the lens up to .26 of what lies outside the bulge
export function barShare(bar: number, bulge: number, measured?: number): number {
  if (measured != null) return Math.min(Math.max(measured, 0), 1);
  const v = Math.min(Math.max(bar, 0), 1), ramp = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  return v * (.17 + .09 * ramp(.1, .9, v)) * (1 - ramp(.78, .96, bulge));
}

function quantiles(density: (x: number) => number, n = 4096, out = 512): Float64Array {
  const sum = new Float64Array(n + 1), q = new Float64Array(out + 1);
  for (let i = 0; i < n; i++) sum[i + 1] = sum[i]! + density((i + .5) / n);
  for (let j = 0, i = 0; j <= out; j++) {
    const t = sum[n]! * j / out;
    while (i < n - 1 && sum[i + 1]! < t) i++;
    q[j] = (i + Math.min(1, (t - sum[i]!) / (sum[i + 1]! - sum[i]!))) / n;
  }
  return q;
}
const radii = once(() => quantiles(x => x * (det.exp(-BAR_K * det.pow(x, (1 / BAR_N))) - det.exp(-BAR_K))));
const angles = (c: number) => once(() => quantiles(x => det.pow((det.cos(x * Math.PI / 2) * det.sin(x * Math.PI / 2)), (2 / c - 1))));
const barAngles = angles(BAR_C), lensAngles = angles(LENS_C);
const at = (t: Float64Array, p: number) => {
  const x = Math.min(Math.max(p, 0), 1) * (t.length - 1), i = Math.min(Math.floor(x), t.length - 2);
  return t[i]! + (x - i) * (t[i + 1]! - t[i]!);
};

export function barPoint(p: number, w: number, q: number): [number, number] {
  const lens = p < LENS_SHARE, c = lens ? LENS_C : BAR_C, scale = lens ? LENS_LENGTH : 1, axis = lens ? lensAxis(q) : BAR_THIN * q;
  const r = scale * at(radii(), lens ? p / LENS_SHARE : (p - LENS_SHARE) / (1 - LENS_SHARE)), turn = 4 * (w - Math.floor(w)), quarter = Math.min(3, Math.floor(turn)), odd = quarter & 1;
  const a = at(lens ? lensAngles() : barAngles(), odd ? 1 - (turn - quarter) : turn - quarter) * Math.PI / 2;
  const u = r * det.pow(det.cos(a), (2 / c)), v = axis * r * det.pow(det.sin(a), (2 / c));
  return [quarter === 1 || quarter === 2 ? -u : u, quarter > 1 ? -v : v];
}
