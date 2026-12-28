import { luminance } from '../../../../core/physics/light/colour/luminance';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { radiance } from '../../../../core/physics/light/planck';

export interface Lamp { at: Vector3; lumens: number; kelvin: number; radiusM: number }

export const LAMPS_MOST = 256;
export { luminance };
const heat = new Map<number, number>();
export function perLumen(kelvin: number, bands: Bands): Vector3 {
  let l = heat.get(kelvin); if (l === undefined) heat.set(kelvin, l = luminance(kelvin));

  const area = 1 / (4 * Math.PI) / l; return [0, 1, 2].map(c => bands.channels[c]!.reduce((a, [um, w]) => a + w * radiance(kelvin, um, bands.z), 0) * area * 1e-6) as Vector3;
}
export const burning = (sunUp: number) => { const t = Math.min(Math.max((3 - sunUp) / 8, 0), 1); return t * t * (3 - 2 * t); };
export interface Shining { at: Vector3; light: Vector3; radius: number }
export const sum = (v: Vector3) => v[0] + v[1] + v[2], far2 = (a: Vector3, b: Vector3) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
export function gathered(all: readonly Shining[], width: number, most = LAMPS_MOST): Shining[] {
  let now = [...all]; for (let w = width; ; w *= 1.6) {
    const cell = new Map<string, { s: number; at: Vector3; light: Vector3; own: Shining[] }>();
    for (const x of now) { const d = Math.hypot(...x.at), step = 2 ** Math.ceil(Math.log2(Math.max(d * w, 1e-6))), key = w > 0 ? [Math.log2(step), ...x.at.map(v => Math.floor(v / step))].join() : String(cell.size), c = cell.get(key) ?? { s: 0, at: [0, 0, 0] as Vector3, light: [0, 0, 0] as Vector3, own: [] }, q = sum(x.light); c.s += q; for (let i = 0; i < 3; i++) { c.at[i]! += x.at[i]! * q; c.light[i]! += x.light[i]!; } c.own.push(x); cell.set(key, c); }
    now = [...cell.values()].map(c => { if (c.own.length === 1) return c.own[0]!; const at = c.at.map(v => v / c.s) as Vector3; return { at, light: c.light, radius: Math.sqrt(c.own.reduce((a, x) => a + sum(x.light) * (far2(x.at, at) + x.radius ** 2), 0) / c.s) }; });
    if (now.length <= most) return now.sort((a, b) => sum(b.light) - sum(a.light) || a.at[0] - b.at[0]);
    if (w <= 0) w = 1e-4;
  }
}
export function shining(lamps: readonly Lamp[], view: (v: Vector3) => Vector3, eye: Vector3, suns: readonly Vector3[], bands: Bands, pixel: number): Shining[] {
  const out: Shining[] = [], each = new Map<number, Vector3>();
  for (const l of lamps) {
    const r = Math.hypot(...l.at), up = Math.max(...suns.map(s => (s[0] * l.at[0] + s[1] * l.at[1] + s[2] * l.at[2]) / r), -1), on = burning(Math.asin(Math.min(up, 1)) * 180 / Math.PI); if (on <= 0) continue;

    const at = l.at.map((x, i) => x / 1e3 - eye[i]!) as Vector3, d = Math.hypot(...at), e = Math.hypot(...eye), dip = Math.sqrt(Math.max(e * e - (r / 1e3) ** 2, 0)) + 60; if (d > dip && d > 200) continue;
    let q = each.get(l.kelvin); if (!q) each.set(l.kelvin, q = perLumen(l.kelvin, bands)); out.push({ at: view(at), light: q.map(x => x * l.lumens * on) as Vector3, radius: l.radiusM / 1e3 });
  }
  return gathered(out, 2 * pixel);
}
