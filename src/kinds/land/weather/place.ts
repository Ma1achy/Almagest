// source: planet-clouds sheets3.sh; km
import type { SheetAt, Vector3, VolAt } from './march/sky';

interface Set_ {   under: number; name: string;   pages: readonly (readonly [number, number, number])[];   vols: readonly (readonly [number, number, number, number, number])[] }
export const SETS: readonly Set_[] = [
  { under: 2, name: 'ground-noon', pages: [[42, 2800, 24], [300, 1300, 100]], vols: [[42, 560, 60, 7, 24], [250, 500, 36, 18, 80]] },
  { under: 60, name: 'plane', pages: [[110, 3600, 80], [500, 1700, 200]], vols: [[110, 760, 50, 8, 80], [500, 500, 36, 18, 200]] },
  { under: 3000, name: 'low-orbit', pages: [[540, 3600, 440], [1900, 2400, 900]], vols: [[540, 900, 40, 18, 440], [1900, 700, 30, 18, 900]] },
  { under: Infinity, name: 'globe-full', pages: [[11000, 6000, 0]], vols: [] },
];
export const hillsAt = (altKm: number) => { const x = Math.min(Math.max(Math.log(altKm / 60) / Math.log(380 / 60), 0), 1); return altKm > 0 ? 1 - x * x * (3 - 2 * x) : 1; };
export const setFor = (altKm: number) => SETS.find(s => altKm < s.under)!;
const dot = (a: Vector3, b: Vector3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (v: Vector3): Vector3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
export function onward(at: Vector3, fwd: Vector3): Vector3 { const k = dot(at, fwd), v: Vector3 = [fwd[0] - k * at[0], fwd[1] - k * at[1], fwd[2] - k * at[2]]; if (Math.hypot(...v) > 1e-3) return unit(v); const n: Vector3 = [-at[2] * at[0], -at[2] * at[1], 1 - at[2] * at[2]]; return Math.hypot(...n) > 1e-6 ? unit(n) : [1, 0, 0]; }
const whole = (n: number) => Math.max(8 * Math.round(n / 8), 64);
export function placed(at: Vector3, fwd: Vector3, altKm: number, radiusKm: number, share = 1): { name: string; sheets: SheetAt[]; vols: VolAt[] } {
  const s = setFor(altKm);
  const on = onward(at, fwd);
  const ahead = (km: number): Vector3 => {
    const a = km / radiusKm;
    const c = Math.cos(a);
    const sn = Math.sin(a);
    return unit([at[0] * c + on[0] * sn, at[1] * c + on[1] * sn, at[2] * c + on[2] * sn]);
  };
  return {
    name: s.name,
    sheets: s.pages.map(([half, size, a]) => ({ c: ahead(a), half, size: whole(size * share) })),
    vols: s.vols.map(([half, cells, levels, top, a]) => ({ c: ahead(a), half, cells, levels, top })),
  };
}
export function shareFor(altKm: number, bytes: number): number { const s = setFor(altKm), all = s.pages.reduce((t, p) => t + 32 * p[1] ** 2, 0); return Math.min(1, Math.sqrt(bytes / all) * 0.995); }
